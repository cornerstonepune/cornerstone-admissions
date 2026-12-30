import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import {
  claimPendingExecution,
  expireAwaitingReplies,
  requeueStalledExecutions,
  resumePendingExecution,
} from '@/lib/automations/engine'
import type { AutomationContext } from '@/lib/automations/engine'
import { runFollowUps } from '@/admissions/lib/follow-ups'
import { runVisitReminders } from '@/admissions/lib/booking'
import { runConversationJobs } from '@/admissions/lib/conversations'
import { runCalendarSync } from '@/admissions/lib/google-calendar'
import { runEmailSync } from '@/admissions/lib/email-sync'
import { runMetaLeads } from '@/admissions/lib/meta-leads'
import { runConsoleHandovers } from '@/admissions/lib/console-handover'

// Conversation jobs (ADR 0039) can upload a recording to Sarvam and wait on Claude.
export const maxDuration = 300

/**
 * Drain due `automation_pending_executions` rows. Meant to be hit
 * on a schedule (Vercel Cron / external pinger) — requires a shared
 * secret via the `x-cron-secret` header to match
 * `AUTOMATION_CRON_SECRET`.
 *
 * The claim step (status = 'running') serves as a simple lock so
 * overlapping invocations don't double-process rows. Best-effort
 * only; expensive SELECT ... FOR UPDATE is avoided in favor of a
 * two-step UPDATE-by-id.
 */
export async function GET(request: Request) {
  const expected = process.env.AUTOMATION_CRON_SECRET
  if (!expected) {
    return NextResponse.json({ error: 'cron not configured' }, { status: 503 })
  }
  const supplied = request.headers.get('x-cron-secret') ?? ''
  const suppliedBuf = Buffer.from(supplied)
  const expectedBuf = Buffer.from(expected)
  if (
    suppliedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(suppliedBuf, expectedBuf)
  ) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Close out wait_for_reply runs whose 24h reply window lapsed. The
  // webhook already refuses to resume them; this just settles their
  // status and explains the outcome on the log.
  const expired = await expireAwaitingReplies()
  const requeued = await requeueStalledExecutions()
  // Admissions follow-ups from the Settings rules (#69): same cron, no second scheduler.
  const followUps = await runFollowUps()
  // Admissions visit reminders (#68, ADR 0030): same cron, no second scheduler.
  const visitReminders = await runVisitReminders()
  // Every meeting on the admissions Google Calendar with its guests (ADR 0049). Never throws.
  const calendar = await runCalendarSync()
  // admissions@ email into the Inbox, filed under each family (ADR 0054). Never throws.
  const email = await runEmailSync()
  // Admitted children not yet in the school console (ADR 0055). Never throws.
  const handovers = await runConsoleHandovers()
  // Instagram and Facebook ad forms the webhook didn't finish (ADR 0061). Never throws.
  const adForms = await runMetaLeads()
  // Admissions conversation log (ADR 0039): transcribe and analyse what the upload and the panel didn't finish.
  // Its failure must not stop the automations below.
  const conversations = await runConversationJobs().catch((e: unknown) => ({
    error: e instanceof Error ? e.message : String(e),
  }))

  const admin = supabaseAdmin()
  const { data: due, error } = await admin
    .from('automation_pending_executions')
    .select('*')
    .eq('status', 'pending')
    .lte('run_at', new Date().toISOString())
    .order('run_at', { ascending: true })
    .limit(50)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!due || due.length === 0) return NextResponse.json({ processed: 0, expired, requeued, followUps, visitReminders, calendar, email, handovers, adForms, conversations })

  let processed = 0
  for (const row of due) {
    if (!(await claimPendingExecution(row.id as string))) continue

    await resumePendingExecution({
      id: row.id as string,
      automation_id: row.automation_id as string,
      // account_id is NOT NULL on automation_pending_executions
      // post-017; the engine uses it for tenant-scoped lookups.
      account_id: row.account_id as string,
      user_id: row.user_id as string,
      contact_id: (row.contact_id as string | null) ?? null,
      log_id: (row.log_id as string | null) ?? null,
      parent_step_id: (row.parent_step_id as string | null) ?? null,
      branch: (row.branch as 'yes' | 'no' | null) ?? null,
      next_step_position: row.next_step_position as number,
      parked_step_id: (row.parked_step_id as string | null) ?? null,
      context: (row.context as AutomationContext) ?? {},
    })
    processed++
  }

  return NextResponse.json({ processed, expired, requeued, followUps, visitReminders, calendar, email, handovers, adForms, conversations })
}
