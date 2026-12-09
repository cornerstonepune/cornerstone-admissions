# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-09 (evening) · **By:** Inlets to the admissions number; staff guide; ADR 0047 · **Model:** see session
**Milestone:** M7 live for testing · **Branch:** claude/jolly-planck-tsl8n6

## State
- QR `/q/<tag>` ×6 → `wa.me/919175138049` (curl-checked live, both domains). Env var fixed in Vercel project
  `cornerstone-admissions`; stray copies removed from `cornerstone-assessment`.
- Facebook: bio, phone, email admissions@, "Learn more" → `/q/insta_fb` (clicked: opens 919175138049); linked WhatsApp
  (99308 09451) disconnected; Messenger + Instagram auto-reply → `/q/insta_fb`. ADR 0047.
- Lakshmi ma'am and Akanksha ma'am are Admin in the portal (DB checked). SIM: postpaid, in Lakshmi ma'am's phone.
- Staff docs in Nimish's Drive: guide PDF (9 pages) and "Admissions contact updates - checklist for Akanksha ma'am"
  (shared with both). Email draft with the PDF is in the personal Gmail (connector), not yet sent.
- Cal.com username: renamed and reverted the same day; still `nimish-shah-zp0z89`. Rename = one switch (ADR 0047).
## Next step
1. Nimish sends the email (or reconnects Gmail as nimish@cornerstoneschool.in for a draft there).
2. Nimish pastes the website brief (in chat, 9 Dec) into a session on the website repo: WhatsApp button `/q/website`,
   only admissions number + email, Neev booking, 60 min / 2 families, one Cal.com constant, privacy line.
3. WhatsApp Manager: Nimish to confirm the profile is saved (about, category, description, address, email, website). Two-step: the number registered 9 Dec 07:23 UTC with a PIN and no error, so two-step is set to that PIN (inferred; the Manager UI no longer shows the tab). Credits loaded by UPI (Nimish, unverified by me). Business verification deferred (needs the school's legal documents).
4. `brochure_offer` NOT submitted (Nimish, 9 Dec): instead, later build brochure/admission templates that send automatically on a pipeline stage change; staff to say which messages per stage (needs spec + ADR). Business Suite Instagram alert → Get Started.
5. G2.3: scan a QR from a fresh phone, book a visit → welcome menu + `visit_confirmed` arrive.
6. Email from the portal: Nimish told staff "in a week or so". Needs a spec + ADR first (send-as admissions@).
## Blocked / open questions
- Google listing (shows 98195 56142): Nimish has no access; Akanksha ma'am's checklist. Justdial same.
- Whose are 99308 09451 / 98195 56142 / 96070 01662: staff should redirect parents.
- Clean-up later: `chatwoot` system user, test WABA, fresh token (save new one before any revoke). ADR 0026 follow-up.
## Don't repeat
- Rename anything parents click only after grepping repo + DB (`flow_nodes`, `admissions_settings`). LESSONS.
- Never connect the admissions number inside Facebook/Instagram/Google; use the `/q/<tag>` link.
