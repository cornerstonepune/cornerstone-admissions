// Every meeting on the admissions Google Calendar, with the admissions guests on it (ADR 0051). wacrm's automations
// cron calls runCalendarSync every run. Meetings reach `visits` from Cal.com, from a logged call, from "Log what
// happened" and from an approved Claude suggestion (all through book_meeting or calcom_book), so reading `visits` here
// covers every path. Cal.com writes its own bookings to the calendar: for those we add the guests to Cal.com's event
// instead of making a second one, and only make our own when Cal.com's isn't there (a booking from before Cal.com
// moved to admissions@). Cal.com removes its own events; we remove only ours.
// Auth: a Google service account with domain-wide delegation, acting as the calendar's user (scope calendar.events).
import { createSign } from "node:crypto";
import { supabaseAdmin } from "@/lib/automations/admin-client";

const SCOPE = "https://www.googleapis.com/auth/calendar.events";
const API = "https://www.googleapis.com/calendar/v3";
const BATCH = 25;
/** Cal.com makes its event a moment before its webhook lands: give it this long before looking for it. */
export const CALCOM_GRACE_MS = 10 * 60_000;
const MINUTES: Record<string, number> = { campus: 45, virtual: 30, phone: 15 };
const KIND_LABEL: Record<string, string> = { campus: "Campus visit", virtual: "Video call", phone: "Phone call" };
const TAG = "admissionsVisit"; // private extended property on events we make
/** Cal.com's events open with "What:" and list "Who:"; a hand-made event at the same moment is left alone. */
const isCalcomEvent = (e: GEvent) => !e.extendedProperties?.private?.[TAG] && /^What:/.test(e.description ?? "") && /\nWho:/.test(e.description ?? "");

export interface CalendarConfig {
  clientEmail: string;
  privateKey: string;
  calendarId: string;
  guests: string[];
}

/** Null when not set up: the sync then does nothing, as the Cal.com webhook does without its secret. */
export function calendarConfig(env: NodeJS.ProcessEnv = process.env): CalendarConfig | null {
  const raw = env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  const calendarId = env.ADMISSIONS_CALENDAR_ID?.trim();
  if (!raw || !calendarId) return null;
  let sa: { client_email?: string; private_key?: string };
  try {
    sa = JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"));
  } catch {
    return null;
  }
  if (!sa.client_email || !sa.private_key) return null;
  const guests = (env.MEETING_GUESTS ?? "")
    .split(",")
    .map((g) => g.trim().toLowerCase())
    .filter((g) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(g));
  return { clientEmail: sa.client_email, privateKey: sa.private_key, calendarId, guests };
}

type Fetch = typeof fetch;

export async function accessToken(cfg: CalendarConfig, fetchImpl: Fetch = fetch, now = Date.now()): Promise<string> {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const iat = Math.floor(now / 1000);
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: cfg.clientEmail,
    sub: cfg.calendarId, // act as the calendar's own user (domain-wide delegation)
    scope: SCOPE,
    aud: "https://oauth2.googleapis.com/token",
    iat,
    exp: iat + 3600,
  })}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(cfg.privateKey, "base64url");
  const res = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${signature}`,
    }),
  });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; error_description?: string; error?: string };
  if (!res.ok || !body.access_token) throw new Error(`Google sign-in failed: ${body.error_description ?? body.error ?? res.status}`);
  return body.access_token;
}

export interface SyncVisit {
  id: string;
  starts_at: string;
  kind: string;
  status: string;
  meeting_url: string | null;
  cal_booking_id: string | null;
  created_at: string;
  gcal_event_id: string | null;
  gcal_owner: "ours" | "calcom" | null;
  campus: { label: string | null } | null;
  lead: { child_name: string | null; grade: string | null; contact: { name: string | null; phone: string | null } | null } | null;
}

/** The event we write for a meeting: who, what, where, and the guests (never the parent: Cal.com invites them). */
export function eventFor(v: SyncVisit, guests: string[]) {
  const parent = v.lead?.contact?.name?.trim() || v.lead?.contact?.phone || "a family";
  const child = [v.lead?.child_name?.trim(), v.lead?.grade?.trim()].filter(Boolean).join(", ");
  const where = v.kind === "campus" ? v.campus?.label?.trim() : null;
  const start = new Date(v.starts_at);
  const end = new Date(start.getTime() + (MINUTES[v.kind] ?? 30) * 60_000);
  const label = KIND_LABEL[v.kind] ?? "Meeting";
  return {
    summary: `${label}${where ? ` (${where})` : ""}: ${parent}${child ? ` · ${child}` : ""}`,
    description: [
      `${label} booked in Cornerstone Admissions.`,
      v.lead?.contact?.phone ? `Parent's phone: ${v.lead.contact.phone}` : null,
      v.meeting_url ? `Video link: ${v.meeting_url}` : null,
    ]
      .filter(Boolean)
      .join("\n"),
    location: v.kind === "virtual" ? (v.meeting_url ?? undefined) : (where ?? undefined),
    start: { dateTime: start.toISOString(), timeZone: "Asia/Kolkata" },
    end: { dateTime: end.toISOString(), timeZone: "Asia/Kolkata" },
    attendees: guests.map((email) => ({ email })),
    extendedProperties: { private: { [TAG]: v.id } },
  };
}

interface GEvent {
  id: string;
  description?: string;
  start?: { dateTime?: string };
  attendees?: { email?: string }[];
  extendedProperties?: { private?: Record<string, string> };
}

class Google {
  constructor(
    private token: string,
    private calendarId: string,
    private fetchImpl: Fetch,
  ) {}
  private async call<T>(method: string, path: string, query: Record<string, string> = {}, body?: unknown): Promise<T | null> {
    const url = new URL(`${API}/calendars/${encodeURIComponent(this.calendarId)}${path}`);
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
    const res = await this.fetchImpl(url.toString(), {
      method,
      headers: { authorization: `Bearer ${this.token}`, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (method === "DELETE" && (res.status === 404 || res.status === 410)) return null; // already gone
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Google Calendar ${method} ${res.status}: ${text.slice(0, 200)}`);
    }
    return res.status === 204 ? null : ((await res.json()) as T);
  }
  /** Events starting exactly at `startsAt` (Cal.com's for its booking, or ours from an earlier run). */
  async at(startsAt: string): Promise<GEvent[]> {
    const t = Date.parse(startsAt);
    const r = await this.call<{ items?: GEvent[] }>("GET", "/events", {
      timeMin: new Date(t).toISOString(),
      timeMax: new Date(t + 60_000).toISOString(),
      singleEvents: "true",
      maxResults: "50",
    });
    return (r?.items ?? []).filter((e) => e.start?.dateTime && Date.parse(e.start.dateTime) === t);
  }
  insert(event: unknown, notify: boolean) {
    return this.call<GEvent>("POST", "/events", { sendUpdates: notify ? "all" : "none" }, event);
  }
  patch(id: string, body: unknown) {
    // Never "all" here: it would email the parent on Cal.com's event too.
    return this.call<GEvent>("PATCH", `/events/${encodeURIComponent(id)}`, { sendUpdates: "none" }, body);
  }
  remove(id: string) {
    return this.call<null>("DELETE", `/events/${encodeURIComponent(id)}`, { sendUpdates: "all" });
  }
}

export interface CalendarRun {
  written: number;
  removed: number;
  failed: number;
  skipped?: string;
  error?: string;
}

const SELECT =
  "id, starts_at, kind, status, meeting_url, cal_booking_id, created_at, gcal_event_id, gcal_owner, " +
  "campus:admissions_settings(label), lead:leads(child_name, grade, contact:contacts(name, phone))";

/**
 * Writes upcoming booked meetings to the calendar and takes off ours that were cancelled or rescheduled. Never throws.
 * Each row is claimed with a conditional update first (gcal_synced_status null -> 'writing', 'booked' -> its new
 * status), so two overlapping runs never both write it. Rows that failed before go last, so they never block new ones.
 */
export async function runCalendarSync(now: Date = new Date(), fetchImpl: Fetch = fetch, cfg = calendarConfig()): Promise<CalendarRun> {
  const run: CalendarRun = { written: 0, removed: 0, failed: 0 };
  if (!cfg) return { ...run, skipped: "not configured" };
  const db = supabaseAdmin();
  try {
    const [toWrite, toRemove] = await Promise.all([
      db
        .from("visits")
        .select(SELECT)
        .eq("status", "booked")
        .is("gcal_synced_status", null)
        .gte("starts_at", now.toISOString())
        .order("gcal_error", { ascending: true, nullsFirst: true })
        .order("starts_at")
        .limit(BATCH),
      db.from("visits").select(SELECT).eq("gcal_synced_status", "booked").in("status", ["cancelled", "rescheduled"]).limit(BATCH),
    ]);
    const error = toWrite.error ?? toRemove.error;
    if (error) throw new Error(error.message);
    if (!toWrite.data?.length && !toRemove.data?.length) return run;

    const g = new Google(await accessToken(cfg, fetchImpl, now.getTime()), cfg.calendarId, fetchImpl);
    const stamp = (id: string, row: Record<string, unknown>) => db.from("visits").update(row).eq("id", id);
    /** True when this run took the row: it still had the status we read. */
    const claim = async (id: string, from: string | null, to: string) => {
      const q = db.from("visits").update({ gcal_synced_status: to }).eq("id", id);
      const { data, error: e } = await (from === null ? q.is("gcal_synced_status", null) : q.eq("gcal_synced_status", from)).select("id");
      if (e) throw new Error(e.message);
      return (data ?? []).length === 1;
    };

    for (const v of (toWrite.data ?? []) as unknown as SyncVisit[]) {
      if (v.cal_booking_id && now.getTime() - Date.parse(v.created_at) < CALCOM_GRACE_MS) continue; // next run
      try {
        if (!(await claim(v.id, null, "writing"))) continue; // another run has it
        const events = await g.at(v.starts_at);
        const mine = events.find((e) => e.extendedProperties?.private?.[TAG] === v.id);
        const calcoms = v.cal_booking_id ? events.filter(isCalcomEvent) : [];
        let eventId: string;
        let owner: "ours" | "calcom";
        if (mine) {
          // made on an earlier run whose stamp failed
          [eventId, owner] = [mine.id, "ours"];
        } else if (calcoms.length === 1) {
          const ev = calcoms[0];
          const have = new Set((ev.attendees ?? []).map((a) => a.email?.toLowerCase()));
          const add = cfg.guests.filter((gst) => !have.has(gst));
          if (add.length) await g.patch(ev.id, { attendees: [...(ev.attendees ?? []), ...add.map((email) => ({ email }))] });
          [eventId, owner] = [ev.id, "calcom"];
        } else {
          // no Cal.com event (an older booking), or two at the same moment and we can't tell which: our own
          const made = await g.insert(eventFor(v, cfg.guests), true);
          [eventId, owner] = [made!.id, "ours"];
        }
        await stamp(v.id, { gcal_event_id: eventId, gcal_owner: owner, gcal_synced_status: "booked", gcal_error: null });
        run.written++;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        console.error("[calendar] could not write meeting", v.id, msg);
        await stamp(v.id, { gcal_synced_status: null, gcal_error: msg.slice(0, 500) }); // tried again next run
        run.failed++;
      }
    }

    for (const v of (toRemove.data ?? []) as unknown as SyncVisit[]) {
      try {
        if (!(await claim(v.id, "booked", v.status))) continue;
        if (v.gcal_owner === "ours" && v.gcal_event_id) {
          await g.remove(v.gcal_event_id);
          run.removed++;
        }
        await stamp(v.id, { gcal_error: null });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        console.error("[calendar] could not remove meeting", v.id, msg);
        await stamp(v.id, { gcal_synced_status: "booked", gcal_error: msg.slice(0, 500) }); // tried again next run
        run.failed++;
      }
    }
    return run;
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error("[calendar] sync failed:", error);
    return { ...run, error };
  }
}
