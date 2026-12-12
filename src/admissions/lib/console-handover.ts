// Hand an admitted child to the school console (ADR 0055). The console's one route, POST /admissions/admit, takes a
// key that opens nothing else (CONSOLE_ADMISSIONS_KEY) and runs once per lead, so a retry is always safe. The lead panel
// sends at once; the 5-minute cron retries what is still pending. Only the console's answer is stored: ids and the
// reasons it put a doubt on the office's list, never anything it read.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/automations/admin-client";
import { consoleBody, type AdmitForm } from "./admit-form";

type Fetch = typeof fetch;
const BATCH = 10;
/** A pending row is retried every run up to this many tries (~4 hours), then waits for staff to press Send again. */
export const MAX_TRIES = 50;

export interface HandoverRow {
  lead_id: string;
  form: AdmitForm;
  status: "pending" | "sent" | "refused";
  tries: number;
  requested_by_email: string | null;
}

export interface ConsoleConfig {
  url: string; // the console engine's base URL
  key: string;
  account: string; // the one portal account whose admissions are the school's (the console has one school)
}

/** Null when not set up: nothing is sent and the row stays pending, as the calendar sync does without its key. */
export function consoleConfig(env: NodeJS.ProcessEnv = process.env): ConsoleConfig | null {
  const url = env.CONSOLE_ENGINE_URL?.trim().replace(/\/+$/, "");
  const key = env.CONSOLE_ADMISSIONS_KEY?.trim();
  const account = env.CONSOLE_ACCOUNT_ID?.trim();
  return url && key && account ? { url, key, account } : null;
}

export type Outcome =
  | { status: "sent"; result: { family: string; child: string | null; made: boolean; exceptions: string[]; already: boolean } }
  | { status: "refused"; error: string }
  | { status: "pending"; error: string };

/** One call to the console. 422 = the console refused the form (staff must correct it); anything else unexpected is
 * retried. Never throws. */
export async function sendToConsole(row: HandoverRow, cfg: ConsoleConfig, fetchImpl: Fetch = fetch): Promise<Outcome> {
  try {
    const res = await fetchImpl(`${cfg.url}/admissions/admit`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-admissions-key": cfg.key },
      body: JSON.stringify(consoleBody(row.lead_id, row.requested_by_email || "admissions portal", row.form)),
      signal: AbortSignal.timeout(20_000),
    });
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.ok) {
      return {
        status: "sent",
        result: {
          family: String(body.family ?? ""),
          child: typeof body.child === "string" ? body.child : null,
          made: body.made === true,
          exceptions: Array.isArray(body.exceptions) ? body.exceptions.map(String) : [],
          // the console had this lead already: what it holds is the first form it took, not necessarily this one
          already: body.already === true,
        },
      };
    }
    const detail = typeof body.detail === "string" ? body.detail : `console answered ${res.status}`;
    return res.status === 422 ? { status: "refused", error: detail } : { status: "pending", error: detail };
  } catch (e) {
    return { status: "pending", error: e instanceof Error ? e.message : String(e) };
  }
}

/** Write the outcome on the row. */
export async function record(db: SupabaseClient, row: HandoverRow, out: Outcome) {
  const update =
    out.status === "sent"
      ? { status: "sent", result: out.result, last_error: null, sent_at: new Date().toISOString(), tries: row.tries + 1 }
      : { status: out.status, last_error: out.error.slice(0, 500), tries: row.tries + 1 };
  const { error } = await db.from("console_handovers").update(update).eq("lead_id", row.lead_id).neq("status", "sent");
  if (error) throw new Error(error.message);
}

export interface HandoverRun {
  sent: number;
  refused: number;
  pending: number;
  skipped?: string;
  error?: string;
}

/** The cron's part: every pending handover, once. Never throws. */
export async function runConsoleHandovers(fetchImpl: Fetch = fetch, cfg = consoleConfig()): Promise<HandoverRun> {
  const run: HandoverRun = { sent: 0, refused: 0, pending: 0 };
  if (!cfg) return { ...run, skipped: "not configured" };
  try {
    const db = supabaseAdmin();
    const { data, error } = await db
      .from("console_handovers")
      .select("lead_id, form, status, tries, requested_by_email")
      .eq("status", "pending")
      .eq("account_id", cfg.account)
      .lt("tries", MAX_TRIES)
      .order("updated_at")
      .limit(BATCH);
    if (error) throw new Error(error.message);
    for (const row of (data ?? []) as HandoverRow[]) {
      const out = await sendToConsole(row, cfg, fetchImpl);
      await record(db, row, out);
      run[out.status]++;
    }
    return run;
  } catch (e) {
    return { ...run, error: e instanceof Error ? e.message : String(e) };
  }
}
