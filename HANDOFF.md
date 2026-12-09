# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-09 · **By:** Admissions number + account ownership; dependency PRs; mcp-server typecheck fix · **Model:** claude-opus-5-5
**Milestone:** M7 live for testing; M2 G2.1/G2.2 passed on the real number · **Branch:** claude/jolly-planck-tsl8n6

## State
- LIVE: +91 91751 38049 on the Cloud API (ids, env vars, rules: ADR 0046). Inbound, replies, welcome menu, call back checked.
- Cal.com (checked by API 9 Dec): name "Cornerstone Admissions", email admissions@, Google Calendar admissions@ for
  bookings and busy-check, nimish@ removed, webhook to /api/admissions/calcom active. Username still `nimish-shah-zp0z89`.
- Merged #129: 7 Dependabot updates in one PR; those 7 PRs and #125 closed. #115 (shadcn) closed: it broke typecheck.
- Templates: 9 migrated from the Test WABA to 2639… and synced 9 Dec; all Approved with new ids (DB checked). LESSONS.
- This branch: shadcn 4.23.1 + fix (root tsconfig excludes `mcp-server`; CI typechecks it on its own install). LESSONS.
## Next step
1. Done 9 Dec: admissions@ Google name "Cornerstone Admissions" + logo (set by admin).
2. Meta: Nimish stays sole admin (ADR 0046); later invite Lakshmi ma'am's own Facebook. Cancel the admissions@ invite.
3. Nimish merges the shadcn/mcp-server PR. No other PRs open.
4. Lakshmi ma'am → Admin in Team members; she must never install WhatsApp with the admissions number.
5. G2.3: book a visit from a phone that has chatted → `visit_confirmed` arrives. Payment method on the WABA. WhatsApp
   profile. Then switch on follow-up rules. Privacy-page draft for the website.
## Blocked / open questions
- Cal.com username → `cornerstone-admissions` and deleting default events 15min/30min/secret: waits for Nimish's yes;
  rename breaks 3 links in the Admissions welcome flow, campus Visit links and the website button.
- Greeting edit in Flows (9 Dec) not verified: no hosted DB access; test from a never-used phone.
- Clean-up: `chatwoot` system user, test WhatsApp account, fresh admissions-bot token (save new one before any revoke).
- ADR 0026 column revoke: follow-up only (ciphertext).
## Don't repeat
- Meta "WhatsApp accounts" ≠ WABA: assign the **Messaging account**. "Invalid parameter" → Graph API Explorer for error_user_msg.
- Local `npm run build` needs CI's dummy env (ci.yml lines 28–31) or it fails on /forgot-password.
