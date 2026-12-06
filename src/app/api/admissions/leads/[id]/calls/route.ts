import { NextResponse } from "next/server";
import { requireRole, toErrorResponse } from "@/lib/auth/account";
import { CALL_OUTCOMES, statusOf } from "@/admissions/lib/pipeline";
import { isUuid } from "@/lib/api/v1/pagination";
import { bookStaffMeeting } from "@/admissions/lib/book-meeting";
import { meetingLine, parseMeeting } from "@/admissions/lib/meetings";
import { istDay } from "@/admissions/lib/conversation-extract";

/**
 * POST /api/admissions/leads/[id]/calls — { outcome, notes?, meeting? } logs a call made now: it closes the lead's open
 * call tasks due by the end of today (India) with this outcome, or, when none is, adds a done call task (lead_activity).
 * A task due later (one staff approved from a conversation, ADR 0044) stays open: a call today doesn't do it.
 * meeting { starts_at, kind, campus_id?, url? } books the meeting the call agreed (ADR 0040) before the call is logged:
 * book_meeting is idempotent, so a retried save books it once. A new meeting gets the WhatsApp confirmation.
 * { task_id } instead ticks one open task off as "Done" (the lead panel's Next up).
 * RLS (107, 110) lets an agent add and close a call task without a rule in their own account.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  // A malformed id would reach Postgres as 22P02 (a 500); refuse it here instead.
  if (!isUuid(id)) return NextResponse.json({ error: "Not a valid id" }, { status: 400 });
  try {
    const { supabase, accountId, userId } = await requireRole("agent");
    const body = (await request.json().catch(() => null)) as {
      outcome?: unknown;
      notes?: unknown;
      meeting?: unknown;
      task_id?: unknown;
    } | null;
    const now = new Date().toISOString();

    if (body?.task_id !== undefined) {
      if (typeof body.task_id !== "string" || !isUuid(body.task_id)) {
        return NextResponse.json({ error: "Not a valid id" }, { status: 400 });
      }
      const { data, error } = await supabase
        .from("lead_activity")
        .update({ done_at: now, outcome: "Done", assigned_to: userId })
        .eq("id", body.task_id)
        .eq("lead_id", id)
        .eq("kind", "call_task")
        .is("done_at", null)
        .select("id");
      if (error) return NextResponse.json({ error: error.message }, { status: statusOf(error.code) });
      if (!data?.length) return NextResponse.json({ error: "That task is already done or gone" }, { status: 404 });
      return NextResponse.json({ ok: true });
    }

    const outcome = body?.outcome;
    if (typeof outcome !== "string" || !(CALL_OUTCOMES as readonly string[]).includes(outcome)) {
      return NextResponse.json({ error: "Pick how the call went" }, { status: 422 });
    }
    const meeting = body?.meeting ? parseMeeting(body.meeting) : null;
    if (meeting && "error" in meeting) return NextResponse.json({ error: meeting.error }, { status: 422 });
    const typed = typeof body?.notes === "string" && body.notes.trim() ? body.notes.trim() : null;
    const notes = meeting ? [meetingLine(meeting), typed].filter(Boolean).join("\n") : typed;
    if (meeting) {
      const error = await bookStaffMeeting(supabase, id, meeting);
      if (error) return NextResponse.json({ error: error.message }, { status: statusOf(error.code) });
    }
    // A call made answers the lead's call tasks due by today (a rule's, a call-back request's): they close with this
    // outcome, so they leave the Today list. Only when none is due is the call logged as a new row.
    const { data: open, error: openErr } = await supabase
      .from("lead_activity")
      .select("id, due_at")
      .eq("lead_id", id)
      .eq("kind", "call_task")
      .is("done_at", null);
    if (openErr) return NextResponse.json({ error: openErr.message }, { status: statusOf(openErr.code) });
    const endOfToday = Date.parse(`${istDay(now)}T23:59:59.999+05:30`);
    const due = (open ?? []).filter((t) => Date.parse(t.due_at as string) <= endOfToday).map((t) => t.id as string);
    if (due.length) {
      const { error: closeErr } = await supabase
        .from("lead_activity")
        .update({ done_at: now, outcome, assigned_to: userId, ...(notes ? { notes } : {}) })
        .in("id", due)
        .is("done_at", null);
      if (closeErr) return NextResponse.json({ error: closeErr.message }, { status: statusOf(closeErr.code) });
      return NextResponse.json({ ok: true }, { status: 201 });
    }
    const { error } = await supabase.from("lead_activity").insert({
      account_id: accountId,
      lead_id: id,
      kind: "call_task",
      due_at: now,
      done_at: now,
      outcome,
      notes,
      created_by: userId,
      assigned_to: userId,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: statusOf(error.code) });
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
