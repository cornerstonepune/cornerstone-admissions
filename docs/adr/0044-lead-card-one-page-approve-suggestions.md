# 0044 — The lead panel is one page; staff approve what Claude suggests

**Date:** 2026-12-06 · **Status:** accepted (Nimish approved the design in chat)

## Context
The lead panel had five tabs (Card, Conversations, Calls, Chat, History). Conversations (ADR 0039) and Calls (ADR 0040)
both logged a call, so staff had two places to do one thing. Claude's school-owned action points silently became call
tasks with nobody checking them, and a follow-up date said on a call ("let's speak again on 24 December") never became
a meeting on the Calendar.

## Decision
- **One page, no tabs, wider (`sm:max-w-2xl`)**, top to bottom: header (child, stage and days, grade · campus · source ·
  parent · phone; Move to…, WhatsApp → `/inbox?c=…` in place of the Chat tab, the … menu), the stage stepper, **Next up**
  (the booked meeting and the lead's open call tasks, each with a tick-box), **Log what happened**, the **suggestion
  boxes**, one **Timeline** (conversations with transcript and recording, calls logged, tasks done, stage moves,
  WhatsApp follow-ups sent, past meetings; newest first), and **Child and parent details** folded at the bottom (Edit
  details opens there). The Calls, Conversations, Chat and History tabs and the old call form are gone.
- **Log what happened** is the single place to log: Call, Visit, Meeting or Note; type, Record or Upload audio; Save goes
  through the conversation route. "Didn't pick up" logs the call outcome "No answer" at once through the calls route,
  with no AI. "Set a meeting" books a meeting by hand (parseMeeting, the same booking and WhatsApp confirmation as a
  call's meeting): the conversation route books it before logging, so a refused booking logs nothing.
- **Approval instead of auto-tasks.** `processConversation` no longer creates call tasks. The sections stay on the row
  as proposals. For each processed conversation not yet reviewed that has something to offer, the panel shows
  "Suggested from this call — approve?": the follow-up meeting (date, time, kind), each school-owned action point as a
  task (text and day editable, at most 5), and the suggested stage move (never pre-ticked). "Approve N" or "Dismiss".
  A meeting already booked for that day leaves the meeting unticked. While a conversation is processed it shows
  "Reading the call…" and the panel looks again every 15 seconds.
- **Claude finds the follow-up**: `follow_up = { date, time, kind }` (kind campus | virtual | phone), the next meeting,
  call or visit both sides agreed. The model gets the conversation's day and weekday in India and resolves relative
  dates against it; `parseExtraction` drops a bad date or time, an unknown kind, or a day before the conversation. Empty
  strings stand for "none" in the JSON schema, like the other sections. A transcript can no longer close its
  `<conversation>` tag to talk to the model from outside it.
- **Migration 129**: `lead_conversations.follow_up jsonb`, `actions_reviewed_at`, `actions_reviewed_by`. Conversations
  already processed are stamped reviewed (their tasks were made automatically; they must not be offered again). Grants
  restated from zero as in 127: staff still have no UPDATE and cannot insert the new columns.
- **`POST /api/admissions/leads/[id]/conversations/[cid]/actions`** `{ meeting?, tasks, stage_id?, dismiss? }`. Agent and
  up. Every item is checked first (meeting by parseMeeting; at most 5 tasks, 1–300 characters, a day from today to a
  year ahead in India, due 10:00 India time, tomorrow by default; the stage must be in the lead's pipeline). The row is
  read under the caller's RLS (this lead, their account; it must be processed), then stamped with the service role
  **only while the stamp is empty, before anything is created** — a double click or two staff at once create nothing
  twice (409). Then, as the caller under RLS: the meeting (`bookStaffMeeting`, shared with the calls and conversation
  routes), the tasks as `call_task` rows (notes = the task, assigned to and created by the caller), the stage move
  (`move_lead`). If any of those fail after the stamp, the answer names each failed item and the stamp stays: staff do
  that item by hand rather than risk a second copy of the rest.
- **A call only answers tasks due by today.** The calls route used to close every open call task on the lead; now it
  closes those due by the end of today (India). An approved task for 24 December stays open after a "Didn't pick up"
  today. `{ task_id }` on the same route ticks one task off as "Done" (Next up's tick-box) — the existing route and RLS
  (agents may update call tasks, migration 107), no new endpoint.

## Consequences
- Changes ADR 0039's "action points the school owns become call tasks" to "are offered for approval".
- Today's "untouched" check reads call logs (lead_activity) only, so a conversation logged in the composer does not by
  itself count as touching the lead (already true for the old Conversations tab). Today is being reworked separately
  (ADR 0043); that work should count a logged conversation as a touch.
- Unverified until a real key: how well Claude finds the follow-up and resolves relative dates in real calls.
- Not done: editing a meeting's campus or link in the suggestion box (it uses the lead's campus; a video link can be
  added on Cal.com or by booking by hand); undoing an approval.
