# 0061 — An Instagram or Facebook ad form opens the enquiry and gets the first WhatsApp at once

**Date:** 2026-12-30 · **Status:** accepted (Nimish asked for it, in chat). Adds to ADRs 0031, 0041.

## Context
The school runs Instagram ads that open Meta's own form (grade band, when, current school, name, phone). The answers sat
in Meta's Leads Centre until someone called the next day; none reached the portal.

## Decision
- **Webhook** `POST /api/admissions/meta-leads` (Page object, field `leadgen`, same Meta app and `META_APP_SECRET` as
  WhatsApp). Meta sends only the lead's id; it is stored in `meta_leads` (migration 137) before we answer, then the
  answers are read from Meta and go through the one door (`intake`), source **Instagram and Facebook** (`insta_fb`).
- **A known family is never changed** by a form (anyone can type any number): it gets the repeat-enquiry note, as from the
  website. Every answer, an email included, is kept as a note only. The grade band names the campus (Nursery–SKG Neev, Grades 1–5 Gurukul).
- **First WhatsApp:** the approved template `ad_enquiry_received`, once per form and once per family in 7 days. The send is
  claimed before it goes out, so a crash loses a message rather than doubling it. A form older than a day gets a
  "please call" note instead.
- **Nothing is lost quietly:** the 5-minute cron retries for about two weeks (Meta keeps leads 90 days); a form with no
  usable phone, or not read by the third try, rings the bell; an unsent WhatsApp leaves a "please call" note.
- **A chat opened from a click-to-WhatsApp ad** (Meta marks its first message with `referral`) is filed under the same
  source and starts the welcome menu, as a QR code does.

## Consequences
- Off until `META_LEADS_TOKEN`, `META_LEADS_PAGE_ID` and `META_LEADS_VERIFY_TOKEN` are set (docs/meta-ads-setup.md).
- The parent's answers are not stored in `meta_leads`, only ids and progress; no signed-in user can read it.
- Meta says a delivery can lag by a few minutes. Only a delivery Meta never makes at all is not caught: Leads Centre still
  has it.
- Not done: loading the forms sent before this went live; telling Meta which leads became visits.
