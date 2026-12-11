# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-11 · **By:** Match admissions UI to the console (ADR 0048) · **Model:** Opus 5.5
**Milestone:** M7 live for testing · **Branch:** claude/project-thread-retm63

## State
- ADR 0048: admissions takes the console's design system by value (tokens, Inter/Geist, kit classes in
  `src/admissions/styles/blocks.css`: table.grid embossed + phone cards, .b-act + data-action kinds, .b-seg, .b-stats,
  .b-gchip, .b-sec). Shared `Table` draws `table.grid list`. Nothing imported from the console repo.
- Samples: Today = one lane table (Reply, Calls, Emails, Stuck); Parents (/contacts) = PageHead, one list (no pages),
  Import typed as upload.
- Live baseline (console probe, 1440, 11 Dec 07:30 UTC): today 10, calendar 11, inbox 10, pipelines 10, contacts 10,
  notifications 10, report 10, dashboard 9, admissions-settings 11, flows 12, automations 11, settings 10, quick-add 12.
- ADR 0050 (PR 138): start a chat from the portal, Inbox names chats "Parent (Child)". ADR 0051 (phone alerts): manifest,
  public/sw.js, push_subscriptions (migration 131), webhook alert; set-up in docs/phone-alerts-setup.md.
## Next step
1. Merge on green, measure on live, then convert the rest page by page to 12/12 at 1440 and 390.
2. 390 runs need same-origin framing (X-Frame-Options DENY today) or a phone; decide in the next PR.
## Blocked / open questions
- None.
## Don't repeat
- Tailwind's `.grid` utility beats the kit's `table.grid` layer: table display rules live unlayered at the end of blocks.css.
