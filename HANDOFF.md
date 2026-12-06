# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-06 · **By:** Daily screens tightened · **Model:** claude-opus-5-5
**Milestone:** M7 hosting live for testing; M2 hand checks open · **Branch:** docs/handoff-daily-screens

## State
- Merged to main, NOT deployed (live still runs 5e8906d, 28 Nov): #118 Set up only for owners/admins, sidebar folded
  by default, one-line page head · #119 Pipeline slim numbers strip, filter bar, two-line cards · #120 Today one ranked
  "Do next" list (ADR 0043) · #121 lead panel on one page, staff approve Claude's suggestions (ADR 0044, migration 129).
- Checked in the local app (1440 px, local test data): all four. Lead card: a simulated processed call → Approve made
  the 24 Dec phone meeting + "Email the fee structure" task; stamp set. Real Claude/Sarvam extraction NOT tested (no keys locally).
- Migration 129 applied to the local DB by psql (not in schema_migrations locally). NOT applied to hosted.
- Local DB has a test conversation on Kabir Deshmukh (72c525fa…) from the check; harmless.
## Next step
1. Nimish's go → deploy main (`git archive origin/main` + `.vercel/` → `vercel deploy --prod --scope cornerstone-school`),
   THEN apply 129 to hosted with psql (order matters, ADR 0044), then compare `has_column_privilege` with local (LESSONS).
2. Confirm `ANTHROPIC_API_KEY` is on Vercel (without it notes save but no suggestions appear). Lakshmi's role: if Admin,
   switch to Agent (Account settings → Members) so Set up hides.
3. Earlier open items: Supabase Auth URL config, scan the six QR codes, permanent WhatsApp token, webhooks/pg_cron to new address.
## Blocked / open questions
- Today "untouched" counts only call logs, so a conversation logged in the composer doesn't mark a lead touched (ADR 0044 note).
- Not stopped server-side: a hand-set meeting plus an approved follow-up on the same day books two (the box starts it unticked).
## Don't repeat
- `~/.zshrc` exports a foreign SUPABASE_SERVICE_ROLE_KEY: local dev must unset it (launch.json does). Use http://localhost:3000.
- Hosted DB password contains `%`: pass it raw via PGPASSWORD. Lint changed folders, not `npm run lint`.
