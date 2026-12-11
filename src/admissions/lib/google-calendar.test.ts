// ADR 0051 · Meetings on the admissions Google Calendar: what is written, where, and what is never touched.
import { generateKeyPairSync } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  toWrite: [] as unknown[],
  toRemove: [] as unknown[],
  stamps: [] as { id: unknown; row: Record<string, unknown> }[],
  claims: [] as { id: unknown; row: Record<string, unknown> }[],
}));

vi.mock("@/lib/automations/admin-client", () => ({
  supabaseAdmin: () => ({
    // A thenable builder: reads resolve to the queued rows, updates are recorded (a claim always succeeds).
    from: () => {
      let row: Record<string, unknown> | null = null;
      let id: unknown = null;
      let removing = false;
      let claim = false;
      const b: Record<string, unknown> = {};
      const self = () => b;
      b.select = () => ((claim = row !== null), b);
      b.update = (r: Record<string, unknown>) => ((row = r), b);
      b.eq = (col: string, v: unknown) => {
        if (col === "id") id = v;
        else if (col === "gcal_synced_status" && !row) removing = true;
        return b;
      };
      b.is = self;
      b.gte = self;
      b.order = self;
      b.in = self;
      b.limit = self;
      b.then = (resolve: (v: unknown) => void) => {
        if (row) {
          if (!claim) h.stamps.push({ id, row });
          else h.claims.push({ id, row });
          return resolve({ data: [{ id }], error: null });
        }
        return resolve({ data: removing ? h.toRemove : h.toWrite, error: null });
      };
      return b;
    },
  }),
}));

import { calendarConfig, eventFor, runCalendarSync, type CalendarConfig, type SyncVisit } from "./google-calendar";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const cfg: CalendarConfig = {
  clientEmail: "sync@example.iam.gserviceaccount.com",
  privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  calendarId: "admissions@school.test",
  guests: ["lakshmi@school.test"],
};
const NOW = new Date("2026-12-11T14:00:00Z");

function visit(over: Partial<SyncVisit> = {}): SyncVisit {
  return {
    id: "v1",
    starts_at: "2026-12-15T04:30:00+00:00",
    kind: "campus",
    status: "booked",
    meeting_url: null,
    cal_booking_id: null,
    created_at: "2026-12-10T10:00:00Z",
    gcal_event_id: null,
    gcal_owner: null,
    campus: { label: "Gurukul" },
    lead: { child_name: "Sarang", grade: "Grade 1", contact: { name: "Anand P", phone: "+919800000000" } },
    ...over,
  };
}

/** A fake Google: records every call; `existing` is what a list at the meeting's time returns. */
function google(existing: unknown[] = []) {
  const calls: { method: string; url: URL; body?: Record<string, unknown> }[] = [];
  const f = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    if (url.host === "oauth2.googleapis.com") return new Response(JSON.stringify({ access_token: "tok" }));
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (method === "GET") return new Response(JSON.stringify({ items: existing }));
    if (method === "DELETE") return new Response(null, { status: 204 });
    return new Response(JSON.stringify({ id: "new-event" }));
  });
  return { f: f as unknown as typeof fetch, calls };
}

beforeEach(() => {
  h.toWrite = [];
  h.toRemove = [];
  h.stamps = [];
  h.claims = [];
});

describe("calendarConfig", () => {
  it("is off until the service account and calendar are set", () => {
    expect(calendarConfig({} as NodeJS.ProcessEnv)).toBeNull();
    expect(calendarConfig({ ADMISSIONS_CALENDAR_ID: "a@b.in" } as unknown as NodeJS.ProcessEnv)).toBeNull();
  });
  it("reads raw or base64 JSON and keeps only real guest addresses", () => {
    const json = JSON.stringify({ client_email: "x@y.com", private_key: "k" });
    const env = { ADMISSIONS_CALENDAR_ID: "a@b.in", MEETING_GUESTS: " Lakshmi@B.in, nope ,", GOOGLE_SERVICE_ACCOUNT_JSON: json };
    expect(calendarConfig(env as unknown as NodeJS.ProcessEnv)?.guests).toEqual(["lakshmi@b.in"]);
    const b64 = { ...env, GOOGLE_SERVICE_ACCOUNT_JSON: Buffer.from(json).toString("base64") };
    expect(calendarConfig(b64 as unknown as NodeJS.ProcessEnv)?.clientEmail).toBe("x@y.com");
  });
});

describe("eventFor", () => {
  it("names the meeting, the family and the campus, invites only the guests, and lasts the kind's length", () => {
    const e = eventFor(visit(), cfg.guests);
    expect(e.summary).toBe("Campus visit (Gurukul): Anand P · Sarang, Grade 1");
    expect(e.attendees).toEqual([{ email: "lakshmi@school.test" }]);
    expect(Date.parse(e.end.dateTime) - Date.parse(e.start.dateTime)).toBe(45 * 60_000);
    const call = eventFor(visit({ kind: "virtual", meeting_url: "https://meet.google.com/x" }), cfg.guests);
    expect(call.location).toBe("https://meet.google.com/x");
  });
});

describe("runCalendarSync", () => {
  it("does nothing when not configured", async () => {
    h.toWrite = [visit()];
    const g = google();
    expect(await runCalendarSync(NOW, g.f, null)).toMatchObject({ skipped: "not configured" });
    expect(g.calls).toHaveLength(0);
  });

  it("writes a staff-booked meeting as our own event after claiming it, emailing the guest, and stamps it", async () => {
    h.toWrite = [visit()];
    const g = google();
    expect(await runCalendarSync(NOW, g.f, cfg)).toMatchObject({ written: 1, failed: 0 });
    const insert = g.calls.find((c) => c.method === "POST")!;
    expect(insert.url.searchParams.get("sendUpdates")).toBe("all");
    expect(insert.url.pathname).toContain(encodeURIComponent("admissions@school.test"));
    expect(h.claims[0].row).toEqual({ gcal_synced_status: "writing" });
    expect(h.stamps[0].row).toMatchObject({ gcal_event_id: "new-event", gcal_owner: "ours", gcal_synced_status: "booked" });
  });

  it("adds the guest to Cal.com's own event instead of making a second one, without emailing the parent", async () => {
    h.toWrite = [visit({ cal_booking_id: "cal-1" })];
    const calcomDesc = "What:\nVisit the school\n\nWho:\nCornerstone Admissions";
    const g = google([
      { id: "hand-made", start: { dateTime: "2026-12-15T10:00:00+05:30" }, description: "Lakshmi's own note" },
      { id: "cal-ev", start: { dateTime: "2026-12-15T10:00:00+05:30" }, description: calcomDesc, attendees: [{ email: "parent@x.com" }] },
    ]);
    await runCalendarSync(NOW, g.f, cfg);
    expect(g.calls.some((c) => c.method === "POST")).toBe(false);
    const patch = g.calls.find((c) => c.method === "PATCH")!;
    expect(patch.url.searchParams.get("sendUpdates")).toBe("none");
    expect(patch.body?.attendees).toEqual([{ email: "parent@x.com" }, { email: "lakshmi@school.test" }]);
    expect(h.stamps[0].row).toMatchObject({ gcal_event_id: "cal-ev", gcal_owner: "calcom" });
  });

  it("makes its own event for a Cal.com booking whose event isn't on this calendar", async () => {
    h.toWrite = [visit({ cal_booking_id: "cal-1" })];
    const g = google([]);
    await runCalendarSync(NOW, g.f, cfg);
    expect(h.stamps[0].row).toMatchObject({ gcal_owner: "ours" });
  });

  it("waits for Cal.com to write a fresh booking before looking", async () => {
    h.toWrite = [visit({ cal_booking_id: "cal-1", created_at: new Date(NOW.getTime() - 60_000).toISOString() })];
    const g = google();
    expect(await runCalendarSync(NOW, g.f, cfg)).toMatchObject({ written: 0 });
    expect(g.calls).toHaveLength(0);
  });

  it("reuses its own event from a run whose stamp failed, so a meeting is never on the calendar twice", async () => {
    h.toWrite = [visit()];
    const g = google([{ id: "ours-1", start: { dateTime: "2026-12-15T04:30:00Z" }, extendedProperties: { private: { admissionsVisit: "v1" } } }]);
    await runCalendarSync(NOW, g.f, cfg);
    expect(g.calls.some((c) => c.method === "POST")).toBe(false);
    expect(h.stamps[0].row).toMatchObject({ gcal_event_id: "ours-1", gcal_owner: "ours" });
  });

  it("removes our own event when the meeting is cancelled, but leaves Cal.com's to Cal.com", async () => {
    h.toRemove = [
      visit({ id: "a", status: "cancelled", gcal_event_id: "ours-1", gcal_owner: "ours" }),
      visit({ id: "b", status: "rescheduled", gcal_event_id: "cal-ev", gcal_owner: "calcom" }),
    ];
    const g = google();
    expect(await runCalendarSync(NOW, g.f, cfg)).toMatchObject({ removed: 1 });
    const deletes = g.calls.filter((c) => c.method === "DELETE");
    expect(deletes).toHaveLength(1);
    expect(deletes[0].url.pathname).toContain("ours-1");
    expect(h.claims.map((c) => c.row.gcal_synced_status)).toEqual(["cancelled", "rescheduled"]);
  });

  it("records a Google failure on the meeting and carries on", async () => {
    h.toWrite = [visit({ id: "a" }), visit({ id: "b", starts_at: "2026-12-16T04:30:00Z" })];
    let n = 0;
    const f = (async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).includes("oauth2")) return new Response(JSON.stringify({ access_token: "t" }));
      if ((init?.method ?? "GET") === "GET") return new Response(JSON.stringify({ items: [] }));
      return n++ === 0 ? new Response("nope", { status: 403 }) : new Response(JSON.stringify({ id: "e2" }));
    }) as typeof fetch;
    expect(await runCalendarSync(NOW, f, cfg)).toMatchObject({ written: 1, failed: 1 });
    expect(h.stamps[0]).toMatchObject({ id: "a", row: { gcal_synced_status: null, gcal_error: expect.stringContaining("403") } });
  });
});
