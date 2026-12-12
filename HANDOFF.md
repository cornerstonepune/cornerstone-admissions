# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-12 · **By:** Create console accounts for admitted children (ADR 0055) · **Model:** Opus 5.5
**Milestone:** M7 live for testing · **Branch:** claude/project-thread-481oxs

## State
- Admitted lead → "School console" box on the lead panel: Admit form (child first/surname, birthday, year joined,
  grade, campus, daycare, joining date, 1-3 parents), prefilled from the lead. Server stores it in `console_handovers`
  (migration 134) and POSTs it to the console engine's `/admissions/admit` (console ADR 0219, PR 1565 in the platform
  repo) with `X-Admissions-Key`. 422 = refused (reason shown, staff correct); other failures retried by the 5-min cron
  (`runConsoleHandovers`, up to 50 tries). Sent is final.
- Nimish chose "Handoff now, merge later": the Supabase merge into the console project is looked at again ~12 Jan.
- Local: 303/304 DB tests (m5-booking "claims at most 50" flaky, pre-existing) and all unit tests pass.

## Live needs (in order, with Nimish's OK)
1. Console: repository secret ADMISSIONS_KEY + deploy engine (after PR 1565 merges).
2. Admissions: migration 134 on the hosted DB (hand-applied, record in schema_migrations).
3. Vercel (cornerstone-admissions): CONSOLE_ENGINE_URL, CONSOLE_ADMISSIONS_KEY, CONSOLE_ACCOUNT_ID; then the manual deploy.
4. One test admission end to end (a made-up family), then delete it in the console.

## Open
- Fees for a new child: the console raises them with `engine fees raise <year>` (idempotent); not automatic.
- A child admitted for 2027-28 shows in the console now with no grade this year (until April).
