import { NextResponse } from "next/server";
import { requireRole, toErrorResponse } from "@/lib/auth/account";
import { isUuid } from "@/lib/api/v1/pagination";
import { supabaseAdmin } from "@/lib/automations/admin-client";
import { parseAdmitForm } from "@/admissions/lib/admit-form";
import { consoleConfig, record, sendToConsole, type HandoverRow } from "@/admissions/lib/console-handover";

/**
 * GET  /api/admissions/leads/[id]/handover — how this lead's handover to the school console stands (null: none yet).
 * POST /api/admissions/leads/[id]/handover — { form } (ADR 0055): an admitted lead's Admit form. Stored, then sent to the
 *      console at once; what the console doesn't take now, the 5-minute cron retries. Agent and up; the lead must be one
 *      the caller can see (RLS) and Admitted. Once sent it is final: 409.
 */

type Ctx = { params: Promise<{ id: string }> };
const COLUMNS = "lead_id, status, tries, last_error, result, form, sent_at, updated_at";
const badId = () => NextResponse.json({ error: "Not a valid id" }, { status: 400 });

export async function GET(_request: Request, context: Ctx) {
  const { id } = await context.params;
  if (!isUuid(id)) return badId();
  try {
    const { supabase } = await requireRole("viewer");
    const { data, error } = await supabase.from("console_handovers").select(COLUMNS).eq("lead_id", id).maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ handover: data ?? null });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request, context: Ctx) {
  const { id } = await context.params;
  if (!isUuid(id)) return badId();
  try {
    const { supabase, userId, accountId } = await requireRole("agent");
    const parsed = parseAdmitForm(((await request.json().catch(() => ({}))) as { form?: unknown }).form);
    if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 422 });

    // RLS read as the caller: a lead of another account reads as missing.
    const { data: lead, error } = await supabase.from("leads").select("id, account_id, admitted_at").eq("id", id).maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!lead || lead.account_id !== accountId) return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    if (!lead.admitted_at) return NextResponse.json({ error: "Move the lead to Admitted first." }, { status: 409 });

    const db = supabaseAdmin();
    const { data: existing } = await db.from("console_handovers").select("status").eq("lead_id", id).maybeSingle();
    if (existing?.status === "sent") {
      return NextResponse.json({ error: "This child is already in the console: change details there." }, { status: 409 });
    }
    const { data: me } = await supabase.auth.getUser();
    const row: HandoverRow = { lead_id: id, form: parsed.form, status: "pending", tries: 0, requested_by_email: me.user?.email ?? null };
    const saved = await db.from("console_handovers").upsert(
      { ...row, account_id: accountId, last_error: null, result: null, requested_by: userId },
      { onConflict: "lead_id" },
    );
    if (saved.error) return NextResponse.json({ error: saved.error.message }, { status: 500 });

    const cfg = consoleConfig();
    if (cfg) await record(db, row, await sendToConsole(row, cfg));
    const { data } = await db.from("console_handovers").select(COLUMNS).eq("lead_id", id).single();
    return NextResponse.json({ handover: data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
