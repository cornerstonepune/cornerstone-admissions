import { NextResponse } from "next/server";
import { requireRole, toErrorResponse } from "@/lib/auth/account";
import { supabaseAdmin } from "@/lib/automations/admin-client";
import { isUuid } from "@/lib/api/v1/pagination";
import { moveLead, statusOf } from "@/admissions/lib/pipeline";
import { parseMeeting } from "@/admissions/lib/meetings";
import { parseTasks } from "@/admissions/lib/actions";
import { bookStaffMeeting } from "@/admissions/lib/book-meeting";

/**
 * POST /api/admissions/leads/[id]/conversations/[cid]/actions — a staff member approves what Claude suggested from a
 * conversation (ADR 0044): { meeting?: { starts_at, kind, campus_id?, url? }, tasks: { text, due }[], stage_id?,
 * dismiss?: true }. Agent and up. Once per conversation: a second review is 409.
 * Everything is checked first. The conversation is read under the caller's RLS (their account, this lead), then
 * stamped reviewed with the service role (staff have no UPDATE on the table, ADR 0039) only while the stamp is empty,
 * BEFORE anything is created, so a double click creates nothing twice. Then, as the caller (RLS): the meeting as a
 * staff-booked one, the tasks as call tasks, the stage move. A failure after the stamp is reported item by item, never
 * dropped silently; the stamp stays.
 */
type Ctx = { params: Promise<{ id: string; cid: string }> };

export async function POST(request: Request, context: Ctx) {
  const { id, cid } = await context.params;
  if (!isUuid(id) || !isUuid(cid)) return NextResponse.json({ error: "Not a valid id" }, { status: 400 });
  try {
    const { supabase, accountId, userId } = await requireRole("agent");
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Send what to approve" }, { status: 400 });
    const dismiss = body.dismiss === true;

    const meeting = !dismiss && body.meeting ? parseMeeting(body.meeting) : null;
    if (meeting && "error" in meeting) return NextResponse.json({ error: meeting.error }, { status: 422 });
    const tasks = dismiss ? [] : parseTasks(body.tasks);
    if ("error" in tasks) return NextResponse.json({ error: tasks.error }, { status: 422 });
    const stageId = !dismiss && typeof body.stage_id === "string" && body.stage_id ? body.stage_id : null;
    if (stageId && !isUuid(stageId)) return NextResponse.json({ error: "Not a valid stage" }, { status: 422 });

    const { data: row } = await supabase
      .from("lead_conversations")
      .select("id, status, actions_reviewed_at")
      .eq("id", cid)
      .eq("lead_id", id)
      .maybeSingle();
    if (!row) return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    if (row.status !== "done") return NextResponse.json({ error: "This conversation is still being read" }, { status: 409 });
    if (row.actions_reviewed_at) return NextResponse.json({ error: "Already reviewed" }, { status: 409 });

    if (stageId) {
      const { data: lead } = await supabase.from("leads").select("deal:deals(pipeline_id)").eq("id", id).maybeSingle();
      const pipelineId = (lead as unknown as { deal: { pipeline_id: string } | null } | null)?.deal?.pipeline_id;
      const { data: stage } = pipelineId
        ? await supabase.from("pipeline_stages").select("id").eq("id", stageId).eq("pipeline_id", pipelineId).maybeSingle()
        : { data: null };
      if (!stage) return NextResponse.json({ error: "That stage isn't in this lead's pipeline" }, { status: 422 });
    }

    // The stamp first, and only if nobody stamped it in the meantime: the one gate against creating twice.
    const { data: stamped, error: stampErr } = await supabaseAdmin()
      .from("lead_conversations")
      .update({ actions_reviewed_at: new Date().toISOString(), actions_reviewed_by: userId })
      .eq("id", cid)
      .eq("lead_id", id)
      .eq("account_id", accountId)
      .is("actions_reviewed_at", null)
      .select("id");
    if (stampErr) {
      console.error("conversation review stamp failed", cid, stampErr.code);
      return NextResponse.json({ error: "Couldn't save the review. Try again." }, { status: 500 });
    }
    if (!stamped?.length) return NextResponse.json({ error: "Already reviewed" }, { status: 409 });
    if (dismiss) return NextResponse.json({ ok: true });

    const failed: { item: "meeting" | "tasks" | "stage"; error: string; status: number }[] = [];
    if (meeting) {
      const error = await bookStaffMeeting(supabase, id, meeting);
      if (error) failed.push({ item: "meeting", error: error.message, status: statusOf(error.code) });
    }
    if (tasks.length) {
      const { error } = await supabase.from("lead_activity").insert(
        tasks.map((t) => ({
          account_id: accountId,
          lead_id: id,
          kind: "call_task",
          due_at: t.dueAt,
          notes: t.text,
          created_by: userId,
          assigned_to: userId,
        })),
      );
      if (error) failed.push({ item: "tasks", error: error.message, status: statusOf(error.code) });
    }
    if (stageId) {
      const moved = await moveLead(supabase, id, stageId);
      if (!moved.ok) failed.push({ item: "stage", error: moved.error, status: moved.status });
    }
    if (failed.length) {
      console.error("conversation actions partly failed", cid, failed.map((f) => `${f.item}:${f.status}`).join(","));
      const words = { meeting: "the meeting wasn't booked", tasks: "the tasks weren't added", stage: "the stage didn't move" };
      return NextResponse.json(
        {
          error: `Approved, but ${failed.map((f) => `${words[f.item]} (${f.error})`).join("; ")}. Do it by hand.`,
          failed: failed.map((f) => f.item),
        },
        { status: failed[0].status },
      );
    }
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
