# 0054 — admissions@ email in the Inbox and on the family page

**Date:** 2026-12-11 · **Status:** accepted (Nimish, decision card "Build the merged Inbox as drawn?" → Build as drawn)

## Context
Nimish: Lakshmi ma'am should manage all parent communication in the portal: receive admissions@ email, an inbox, the
system tags it, and each family page shows the whole history. Mock and self-critique: project files
`admissions-email/mock/`. Most leads have no email on file, so mail from unknown senders must be easy to file.

## Decision
- **One Inbox, one thread per family.** A family's email sits in the same `conversations` row as their WhatsApp chat,
  drawn among the WhatsApp messages by time (MessageThread `extraItems`). Filter tags: All families · Email · Not linked.
  A row whose last word was an email shows a mail mark and the subject.
- **Reply by the parent's last channel.** A WhatsApp / Email switch above the composer, defaulting to how the parent
  last wrote. Email replies go from admissions@ to that one parent (In-Reply-To, same Gmail thread), land in its Gmail
  Sent, and are stored at once. Each email card has its own Reply. Nothing is ever sent without a press of Send; no bulk.
- **Gmail API through the ADR 0049 service account**, acting as the mailbox (`ADMISSIONS_MAILBOX`, default
  `ADMISSIONS_CALENDAR_ID`), scope `gmail.modify`. The automations cron (every 5 minutes) reads new mail
  (no spam/bin/drafts/promotions/social/updates/forums, no no-reply senders), the first run 60 days back.
- **`email_messages`** (migration 133). The parent's address is `party_email` (sender of mail in, recipient of mail out).
  Mail from an address on a contact files itself under that family; the rest is "Not linked". Staff may change only
  tags, read and hidden (column grants); the service role writes mail. A trigger keeps a filed email in its own
  account under its own parent's conversation. `link_email_sender(address, contact)` (agent+, own account) files every
  email from that address, saves it on the parent when they have none, and finds or makes their conversation. The cron
  also files waiting mail once an address appears on a family.
- **Not linked**: suggestions (same address, a phone written in the email, parent's or child's name), a search, "New
  family from this email" (Quick add's intake, then link), and "Hide from Inbox" for vendors (stays in Gmail).
- **Tags by keyword rules in code** (Enquiry, Visit, Documents, Fees, Transport, Daycare), editable. No model reads mail.
- **Mail is shown as text.** HTML becomes text; quoted history ("On … wrote:", Outlook headers) folds behind "Show quoted
  text". Attachments stay in Gmail and download through the portal on demand (`application/octet-stream`, attachment).
- **Family page timeline** adds WhatsApp (one entry per day, every message in full) and email to calls, meetings and
  stage moves, with filter tags All · WhatsApp · Email · Calls, meetings, steps.

## Considered
- A separate Email tab with a full-width table: two places to look for one family; Nimish chose the merged thread.
- A model tagging each email: cost and unexplained tags for a list keyword rules cover; can come later.
- Gmail push (Pub/Sub) for instant mail: more Google set-up; 5 minutes is enough for now.
- Storing attachments: duplicates private documents outside Gmail for no gain.

## Not done
- Sending attachments from the portal (reply from Gmail for now). Read state isn't written back to Gmail.
- Email isn't on realtime: new mail shows on the next refresh (cron 5 min; the Inbox refreshes on focus).
- Unverified until live: Gmail `after:<epoch>` search on this mailbox, and delegation of gmail.modify.

## Amendment, 11 Dec 2026 (after the first live day)

- The Inbox is two panes, like WhatsApp Web: list and one conversation. The family details panel starts closed.
- List rows are one line of preview, truncated (Nimish: the wrapped rows looked crowded); the full text is on hover.
- A family thread marks every switch between WhatsApp and email with a labelled line; email is a white card.
- Not linked mail opens in one column with a slim "Not linked to a family" bar: best guess, search, New family, Not a parent.
- Replies can carry up to 5 files, 4 MB together (the hosting limit on one request). Sent files get Gmail's ids.
- Mail from system senders (no-reply, mailer-daemon) and lists (List-Unsubscribe, List-Id, bulk) is stored but
  hidden, untagged and read, unless the address is a family's. Staff mail stays visible (forwards, web forms).
- Large sends (files) go through Gmail's upload endpoint.

## Amendment 2, 11 Dec 2026 (Inbox redesign, Nimish's "too crowded" review)

- Filter tags are All / WhatsApp / Email / Not linked. WhatsApp = families with any WhatsApp in their thread.
- Staff (@cornerstoneschool.in), no-reply and notification senders stay in Not linked but under a folded
  "Staff and system mail" group, outside the count. Staff mail is not hidden outright (forwards, web forms).
- Machine tags show only in a family thread, where staff can change them; never on Not linked mail.
- The email composer is one row (Attach, a box that grows, Send) under the "Reply by" switch; list times read
  "2:33 pm / Yesterday / Tue / 9 Dec" (India time); a row carries one mark at most (the unread count).
- Blocked or not-installed phone alerts are a short button in the page head; the how-to opens on press.
