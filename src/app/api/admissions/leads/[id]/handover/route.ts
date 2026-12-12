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

    const cfg = consoleConfig();
    if (cfg && cfg.account !== accountId) {
      return NextResponse.json({ error: "This account's admissions do not go to the school console." }, { status: 403 });
    }
    const db = supabaseAdmin();
    const { data: me } = await supabase.auth.getUser();
    const row: HandoverRow = { lead_id: id, form: parsed.form, status: "pending", tries: 0, requested_by_email: me.user?.email ?? null };
    const fields = { form: row.form, status: "pending", tries: 0, last_error: null, result: null, requested_by: userId, requested_by_email: row.requested_by_email };
    // never over a sent one: the update skips it, and a second insert for the lead is a unique violation
    const updated = await db.from("console_handovers").update(fields).eq("lead_id", id).neq("status", "sent").select("lead_id");
    if (updated.error) return NextResponse.json({ error: updated.error.message }, { status: 500 });
    if (!updated.data?.length) {
      const inserted = await db.from("console_handovers").insert({ ...fields, lead_id: id, account_id: accountId });
      if (inserted.error?.code === "23505") {
        return NextResponse.json({ error: "This child is already in the console: change details there." }, { status: 409 });
      }
      if (inserted.error) return NextResponse.json({ error: inserted.error.message }, { status: 500 });
    }

    if (cfg) await record(db, row, await sendToConsole(row, cfg));
    const { data } = await db.from("console_handovers").select(COLUMNS).eq("lead_id", id).single();
    return NextResponse.json({ handover: data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
