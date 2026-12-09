# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-09 · **By:** Admissions number + account ownership; dependency PRs combined · **Model:** claude-opus-5-5
**Milestone:** M7 live for testing; M2 G2.1/G2.2 passed on the real number · **Branch:** claude/jolly-planck-tsl8n6

## State
- LIVE: +91 91751 38049 on the Cloud API (ids, env vars, rules: ADR 0046). Inbound, replies, welcome menu, call back checked.
- Cal.com (checked by API 9 Dec): name "Cornerstone Admissions", email admissions@, Google Calendar admissions@ for
  bookings and busy-check, nimish@ removed, webhook to /api/admissions/calcom active. Username still `nimish-shah-zp0z89`.
- This branch: the 7 green Dependabot updates in one PR (#126, #117, #116, #113, #112, #111, #110); local lint,
  typecheck, 2209 tests and build pass. #115 (shadcn) left out: it breaks mcp-server typecheck.
## Next step
1. Nimish: admin.google.com → Users → admissions@ → photo + name "Cornerstone Admissions" (user can't change own photo).
2. Nimish: Meta Business settings → People → invite admissions@, full control; Nimish stays admin.
3. Close #125 (old 6 Dec handoff, superseded) and #115 once Nimish agrees; Dependabot PRs close themselves after merge.
4. Lakshmi ma'am → Admin in Team members; she must never install WhatsApp with the admissions number.
5. WhatsApp profile (logo, address, website). Submit admission templates → G2.3. Privacy-page draft for the website.
## Blocked / open questions
- Cal.com username → `cornerstone-admissions` and deleting default events 15min/30min/secret: waits for Nimish's yes;
  rename breaks 3 links in the Admissions welcome flow, campus Visit links and the website button.
- Greeting edit in Flows (9 Dec) not verified: no hosted DB access; test from a never-used phone.
- Clean-up: `chatwoot` system user, test WhatsApp account, fresh admissions-bot token (save new one before any revoke).
- ADR 0026 column revoke: follow-up only (ciphertext).
## Don't repeat
- Meta "WhatsApp accounts" ≠ WABA: assign the **Messaging account**. "Invalid parameter" → Graph API Explorer for error_user_msg.
- Local `npm run build` needs CI's dummy env (ci.yml lines 28–31) or it fails on /forgot-password.
