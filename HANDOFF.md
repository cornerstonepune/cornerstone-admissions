# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-11 · **By:** Match admissions UI to the console (ADR 0052-0053) · **Model:** Opus 5.5
**Milestone:** M7 live for testing · **Branch:** claude/project-thread-retm63

## State
- Main 5ef1784 = PRs 136-139. Migrations 130, 131, 132 APPLIED on live (11 Dec). Deploy line sent to Nimish 14:26 UTC.
- ADR 0053 (PR 137): grades are a fixed list (src/admissions/lib/grades.ts); `leads.daycare` yes/no beside any grade
  (migration 131 cleaned old typed grades); lead card shows what fits, the rest behind (i); time-in-stage filter tags.
- ADR 0052 (PR 137): menu is eight doors; Insights = one page (dashboard + period report, /report redirects);
  Settings door with tabs Admissions / Flows / Rules / Account (src/admissions/components/section-tabs.tsx).
- ADR 0049: meetings on the admissions@ Google Calendar (off until Google env set). ADR 0050: start a chat, chats read
  "Parent (Child)". ADR 0051: phone alerts + installable app; VAPID keys in Vercel, then deploy once more (public key
  is baked in at build).
## Next step
1. After Nimish's deploy: check /pipelines, /dashboard, settings tabs live at 1440 and 390.
2. Same console-kit pass on inbox, contacts, calendar (live probe scores).
3. Old WhatsApp chats import: waiting on which number and how many chats.
## Blocked / open questions
- Calendar sync: a claim stuck at 'writing' (run killed) is never retaken; stamp errors unchecked.
- Board doesn't refresh after a lead is deleted from the panel (toast only).
## Don't repeat
- Migration and ADR numbers collide across threads: check main and open PRs before numbering; a renumber
  must not touch another thread's references.
- Live migrations are applied by hand; deploy only after the migration the code needs is live.
- `visits.status` is an enum (visit_status): compare with `::text` in SQL.
