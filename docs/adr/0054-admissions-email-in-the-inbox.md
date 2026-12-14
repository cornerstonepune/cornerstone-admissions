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

## Amendment 3, 14 Dec 2026 (the first email to a family who has never written)

Nimish asked how staff write the first email to a parent who has never written. It already worked through Inbox › New
chat › Email when the family had an address on file, but with no address the Email switch was hidden and nothing said why.
- The WhatsApp | Email switch now shows for every open family. With no address on file, the email composer asks for the
  parent's email; the send route takes it as `to` only when the family has none, sends to that one address, then saves it
  to the family as the caller (only if the address is still the one read, so nothing on file is overwritten).
- With no inbound email, the composer replies under the last email sent to the family, as the server already did.
- "New chat" is now "New message"; its text says the thread also takes email.
- Rejected: a separate Compose screen sending to any typed address. Mail not tied to a family breaks one thread per
  family, and staff can already add a family first. Still one address per email, still staff-pressed Send, no bulk.

## Amendment 4, 14 Dec 2026 (both parents on one email)

The admissions team asked to send one email to both parents, like a cc, but a family held only one address.
- Migration 135 adds `contacts.email2`, the second parent's email. It is nullable and additive. This is the one exception
  to "upstream tables untouched" (ADR 0009): the address belongs to the parent record that every email path already reads,
  so a side table would only add a join. Edit details on the family page has "Second parent's email".
- Mail from either address files into the family's thread: the sync matches `email`, then `email2`. Linking a "Not
  linked" sender to a family that already has a first address saves the new one as `email2` if `email2` is empty.
  `link_email_sender` is replaced in 135 to do this.
- The composer lists the address replied to plus both saved addresses, all ticked to start with. Staff can leave any of
  them off, but at least one must stay. The send route takes `to` as a list, and every address must be saved on this
  family or be the one replied to. The rule from the security review changes from "one address" to "only this
  family's own addresses". All go in To, in one email. Send is still pressed by staff, and nothing goes out in bulk.
- Still open: Quick add asks for one email only, so the second address is added on the family page.
