# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-09 · **By:** Admissions WhatsApp number connected · **Model:** claude-opus-5-5
**Milestone:** M7 live for testing; M2 G2.1/G2.2 passed on the real number · **Branch:** claude/jolly-planck-tsl8n6

## State
- LIVE: +91 91751 38049 on the Cloud API (ids, env vars, rules: ADR 0046; steps: docs/whatsapp-test-number.md end).
  Checked by Nimish 9 Dec: inbound in Inbox, reply delivered, welcome menu on a first-time phone, call back on Today.
- Vercel production got META_APP_SECRET, META_APP_ID, ADMISSIONS_WHATSAPP_NUMBER, ENCRYPTION_KEY (new, 9 Dec). Meta app
  published. Display name "Cornerstone Admissions".
- Not deployed from this branch: docs only (ADR 0046, PROJECT.md M2, LESSONS, setup doc). Main's frame fix (ADR 0045)
  still waits for Nimish's go from 6 Dec — not checked this session whether it shipped.
## Next step
1. admissions@ exists (9 Dec). Cal.com: Nimish changes the email in Settings, then connects admissions@'s calendar. Then via
   CAL_API_KEY (account id 3370758): email → admissions@, maybe username → `cornerstone-admissions` (needs Nimish's yes;
   breaks links: 3 in the Admissions welcome flow, campus Visit links, website button). Someone signed in as
   admissions@ connects its Google Calendar in Cal.com (today it writes to nimish@).
2. Lakshmi ma'am → Admin in Team members; she must never install WhatsApp with the admissions number.
3. WhatsApp profile (logo, address, website) in WhatsApp Manager. Submit admission templates → G2.3.
4. Draft a privacy-page section (WhatsApp, admissions system, Claude, Sarvam) for the website's maintainer.
## Blocked / open questions
- Clean-up once stable: `chatwoot` system user (full control of the app), test WhatsApp account, fresh admissions-bot
  token (current one passed through a browser URL). Never "Revoke tokens" without replacing the token in Settings first.
- Name decided: "Cornerstone Admissions" (ADR 0046). Cal.com name set; its email is still nimish@ (the API ignored the change).
- ADR 0026 column revoke: follow-up only (ciphertext).
## Don't repeat
- Meta "WhatsApp accounts" ≠ WABA: assign the **Messaging account**. "Invalid parameter" → Graph API Explorer for error_user_msg.
- `~/.zshrc` exports a foreign SUPABASE_SERVICE_ROLE_KEY: local dev must unset it. Hosted DB password contains `%`.
