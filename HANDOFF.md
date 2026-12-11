# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-11 · **By:** Answer admissions team's portal checks (ADR 0049) · **Model:** Opus 5.5
**Milestone:** M7 live for testing · **Branch:** claude/project-thread-ne6bf6

## State
- ADR 0049: the automations cron writes every booked meeting (`visits`) to the admissions@ Google Calendar with
  `MEETING_GUESTS` (lakshmi@) on it; Cal.com's own events get the guest added, not duplicated; ours are removed on
  cancel/reschedule. Migration 130 adds gcal_* columns to visits. Off until the three env vars are set.
- Setup for Nimish: docs/google-calendar-setup.md (service account + domain-wide delegation, Vercel env, redeploy).
- Found 11 Dec: Lakshmi ma'am books visits in her own calendar (12 Dec x3 not in the app); Cal.com can't see them
  until her calendar is shared with admissions@ and ticked for conflicts (setup step 4).
## Next step
1. Merge on green; Nimish applies migration 130 to the hosted DB, sets env, deploys; check the calendar on live.
2. Old WhatsApp chats import (history + families): waiting on which number and how many chats.
## Blocked / open questions
- Loading Lakshmi ma'am's calendar-only visits into the app sends WhatsApp reminders to parents: needs Nimish's OK.
## Don't repeat
- `visits.status` is an enum (visit_status): compare with `::text` in SQL.
