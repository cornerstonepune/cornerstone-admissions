# 0061 — An Instagram or Facebook ad form opens a chat, not a lead, and gets the first WhatsApp at once

**Date:** 2026-12-30 · **Status:** accepted (Nimish asked for it, in chat). Adds to ADRs 0031, 0041.

## Context
The school runs Instagram ads that open Meta's own form (grade band, when, current school, name, phone). The answers sat
in Meta's Leads Centre until someone called the next day; none reached the portal.

## Decision
- **Webhook** `POST /api/admissions/meta-leads` (Page object, field `leadgen`, same Meta app and `META_APP_SECRET` as
  WhatsApp). Meta sends only the lead's id; it is stored in `meta_leads` (migration 137) before we answer, then the
  answers are read from Meta and put on the family's chat (`conversations.ad_enquiry`).
- **No lead by itself** (Nimish, 30 Dec): the form makes the contact and the chat only. The family's replies don't make one
  either; a call-back tap rings everyone's bell instead of the Today list. A lead comes from staff pressing **Make this a
  lead**, from a visit the family books (a visit needs a lead; source stays Instagram and Facebook), or from a scanned QR.
- **Make this a lead** sits in every chat whose family has no lead, whatever opened it, filled in from the ad form and the
  WhatsApp answers; only the parent's name is required. Emails not linked to a family have the same button (was New family).
  The Inbox gets an Instagram tag and a "No lead yet" filter. Everyone else who writes on WhatsApp still gets a lead at once
  (ADR 0031).
- **A family with an open lead** keeps its chat and lead; the lead gets the repeat-enquiry note.
- **A known family is never changed** by a form (anyone can type any number): every answer, an email included, is also kept as a note. The grade band names the campus (Nursery–SKG Neev, Grades 1–5 Gurukul).
- **First WhatsApp:** the approved template `ad_enquiry_received`, once per form and once per family in 7 days. The send is
  claimed before it goes out, so a crash loses a message rather than doubling it. A form older than a day gets a
  "please call" note instead.
- **Nothing is lost quietly:** the 5-minute cron retries for about two weeks (Meta keeps leads 90 days); a form with no
  usable phone, or not read by the third try, rings the bell; an unsent WhatsApp leaves a "please call" note.
- **A chat opened from a click-to-WhatsApp ad** (Meta marks its first message with `referral`) is filed under the same
  source and starts the welcome menu, as a QR code does.
- **"Chat on WhatsApp" after the form** (amended 30 Dec). An ad can offer it, and Meta then writes the parent's first
  message for them ("Hello! I filled in your form…" and their answers). That message is the same enquiry as the form:
  its answers go on the chat, no lead is made, and the family gets one first message. If the message comes first, that is
  the welcome menu; if the form does, the template. Both take the same claim (`claim_meta_reply`; the message gets its own
  `meta_leads` row, whose id starts with 0). If its answers can't be put on the
  chat, a lead is made. A first message that failed can be replaced by the menu once they write; a menu that fails leaves
  a "please call" note. Only Meta's exact opening with at least one answer counts. A parent who types one number and writes from another has two chats, and the typed number is in the note.

## Consequences
- Off until `META_LEADS_TOKEN`, `META_LEADS_PAGE_ID` and `META_LEADS_VERIFY_TOKEN` are set (docs/meta-ads-setup.md).
- The parent's answers are not stored in `meta_leads`, only ids and progress; no signed-in user can read it.
- Meta says a delivery can lag by a few minutes. Only a delivery Meta never makes at all is not caught: Leads Centre still
  has it.
- Not done: loading the forms sent before this went live; telling Meta which leads became visits.
