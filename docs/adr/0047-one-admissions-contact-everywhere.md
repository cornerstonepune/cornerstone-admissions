# 0047: One admissions contact everywhere parents look

**Date:** 2026-12-09 · **Status:** accepted (Nimish, in chat)

## Context
After the number went live (ADR 0046), every place parents find the school was checked. The QR links still opened
the Meta test number, because `ADMISSIONS_WHATSAPP_NUMBER` was set in the wrong Vercel project. Facebook's WhatsApp
button opened +91 99308 09451. Google's listing shows +91 98195 56142, and the website shows only +91 96070 01662 and
admin@. None of those reach the Inbox.

## Decision
- **Parents see one contact:** +91 91751 38049, for calls and WhatsApp, and admissions@cornerstoneschool.in. This
  applies on the website (every page, including the footer, /careers and /privacy), Facebook, Instagram, Google,
  Justdial, and printed material. No other school number or admin@ is shown to parents.
- **The SIM is postpaid and sits in Lakshmi ma'am's phone.** Calls and SMS are fine there; WhatsApp is never installed
  on it (ADR 0046 stands). Calls are not logged automatically: staff add new families with Add a family.
- **Links carry their source:** social media uses `/q/insta_fb` and the website `/q/website`. A wa.me link loses the
  tag. Facebook uses a "Learn more" button with that link; the Page has no linked WhatsApp account. Never connect
  +91 91751 38049 inside Facebook or Instagram: that flow may register it on the app.
- **The Cal.com username rename (to `cornerstone-admissions`) is one coordinated switch.** Cal.com does not redirect
  an old username (tried 9 Dec: the old links 404'd within minutes, so it was reverted). Before renaming, change the
  `CAL` base in `src/lib/flows/templates.ts` and the test, the 3 welcome-flow nodes (neev_link, gurukul_link,
  online_link), the 2 campus `visit_link` settings, the website's single Cal.com constant, and the guide.
- **The website is changed from its own repo**, through a brief Nimish pastes there. This repo never opens it
  (CLAUDE.md isolation).

## Consequences
- Staff material, outside the repo (Nimish's Drive): the guide PDF "Cornerstone Admissions - simple guide", and the
  checklist for Akanksha ma'am covering Instagram, the Google listing, Justdial and print.
- Nimish has no access to the Google listing. Akanksha ma'am updates it and adds nimish@ as a second owner.
