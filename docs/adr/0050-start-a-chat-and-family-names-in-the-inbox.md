# 0050 — Start a WhatsApp chat from the portal; chats named "Parent (Child)"

**Date:** 2026-12-11 · **Status:** accepted (Nimish, in chat)

## Context
Nimish: the portal should work like WhatsApp on a phone. The family's WhatsApp button opened the Inbox list when the
deal had no conversation id (every imported or staff-added family), there was no way to start a chat, and chats were
named by the parent's WhatsApp name or number, which Lakshmi ma'am can't match to a child.

## Decision
- **`POST /api/admissions/chat {contact_id}`** finds the parent's one chat or makes it (agent+, under RLS; the unique
  index of migration 036 settles a race). It sends nothing. The family panel's WhatsApp button and **Inbox › New chat**
  (search parent, child or number; no match → Add a family) both use it, then open `/inbox?c=<id>`.
- **A chat with no message from the parent counts as outside the 24-hour window**: the composer shows the template
  picker, never a free-text box Meta would refuse. Before, an empty chat looked open.
- **Names:** the Inbox reads `contact → leads(child_name)` (a separate `INBOX_CONVERSATION_SELECT`, so the public v1 API
  is unchanged) and shows `familyLabel`: "Parent (Child)", "Parent of Child" when the parent has no real name, else the
  number. Inbox search matches the child too. Display only: `contacts.name` is not rewritten, so Cal.com matching,
  templates and imports see the same data.

## Not done
- Free text after 24 hours of silence: impossible on the Cloud API (templates only).
- Calls, email in the Inbox, phone notifications: separate decisions (see the thread's gap list).
