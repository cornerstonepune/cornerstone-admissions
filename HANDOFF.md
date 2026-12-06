# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-06 · **By:** Menu on hover, Today in four cards · **Model:** claude-opus-5-5
**Milestone:** M7 hosting live for testing; M2 hand checks open · **Branch:** fix/frame-hover-menu-today

## State
- LIVE since 6 Dec (main 127e49a, deploy cornerstone-admissions-lm4b6xcn3): #118 Set up only for owners/admins, sidebar folded
  by default, one-line page head · #119 Pipeline slim numbers strip, filter bar, two-line cards · #120 Today one ranked
  "Do next" list (ADR 0043) · #121 lead panel on one page, staff approve Claude's suggestions (ADR 0044, migration 129).
- Checked in the local app (1440 px, local test data): all four. Lead card: a simulated processed call → Approve made
  the 24 Dec phone meeting + "Email the fee structure" task; stamp set. Real Claude/Sarvam extraction NOT tested (no keys locally).
- Hosted DB: 129 applied after the deploy (0 conversations there, so the backfill touched nothing); column grants match
  local on all 27 columns; 128 (already applied) and 129 now recorded in schema_migrations. Local: 129 not recorded.
- Vercel production has ANTHROPIC_API_KEY and SARVAM_API_KEY set (names checked, values not). /login 200, approve route 401.
- Local DB has a test conversation on Kabir Deshmukh (72c525fa…) from the check; harmless.
- Nimish on the live release (his laptop, 1280 × 598): menu should hide and show on hover; Dashboard tiles uneven and
  cut off; Today too dry; always a scroll. Fixed on this branch (ADR 0045), checked locally at 1280 × 598: no page scrolls
  sideways or past the window. NOT live: production waits for Nimish's go after he sees the screenshots.
## Next step
0. Nimish's go → deploy main as before (no migration this time). Screenshots were sent in chat.
1. Nimish clicks through live: log a real call on one lead → suggestions appear → Approve. First real Claude/Sarvam run.
2. Lakshmi's role unknown (not read): if Admin, switch to Agent (Account settings → Members) so Set up hides.
3. Earlier open items: Supabase Auth URL config, scan the six QR codes, permanent WhatsApp token, webhooks/pg_cron to new address.
## Blocked / open questions
- Today "untouched" counts only call logs, so a conversation logged in the composer doesn't mark a lead touched (ADR 0044 note).
- Not stopped server-side: a hand-set meeting plus an approved follow-up on the same day books two (the box starts it unticked).
## Don't repeat
- `~/.zshrc` exports a foreign SUPABASE_SERVICE_ROLE_KEY: local dev must unset it (launch.json does). Use http://localhost:3000.
- Hosted DB password contains `%`: split HOSTED_DB_URL into PGUSER/PGPASSWORD/PGHOST/PGPORT/PGDATABASE; never pass the URL. Lint changed folders, not `npm run lint`.
