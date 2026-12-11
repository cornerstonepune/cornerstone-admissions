# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-11 · **By:** Answer admissions team's portal checks (ADR 0049-0051) · **Model:** Opus 5.5
**Milestone:** M7 live for testing · **Branch:** claude/phone-alerts

## State
- ADR 0049 (merged, PR 136): the cron writes every booked meeting to the admissions@ Google Calendar with
  `MEETING_GUESTS` (lakshmi@) on it. Migration 130 is APPLIED on live (11 Dec). Off until the Google env is set
  (docs/google-calendar-setup.md).
- ADR 0050 (merged, PR 138): start a chat from the portal (family WhatsApp button, Inbox › New chat); chats read
  "Parent (Child)"; an empty chat offers templates only.
- ADR 0051 (PR 139): phone alerts + installable app: manifest, public/sw.js, push_subscriptions (migration 132),
  webhook alert to current members only; set-up in docs/phone-alerts-setup.md.
- Lakshmi ma'am books visits in her own Google calendar; Cal.com can't see them until her calendar is shared with
  admissions@ and ticked for conflicts (calendar setup step 4).
## Next step
1. Merge 139 on green; apply 132 on live; Nimish sets VAPID keys + Google env and deploys.
2. Old WhatsApp chats import: waiting on which number and how many chats. Email in the Inbox: another thread.
## Blocked / open questions
- Calendar sync follow-up: a claim stuck at 'writing' (run killed) is never retaken; stamp errors unchecked.
## Don't repeat
- `visits.status` is an enum (visit_status): compare with `::text` in SQL.
- Migration numbers collide across threads: check main and open PRs before numbering.
