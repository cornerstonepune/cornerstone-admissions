# 0060 — A follow-up date takes a family off Today until the day before

**Date:** 2026-12-22 · **Status:** accepted (Nimish, in chat). Adds to ADR 0043.

## Context
Staff booked a phone call with a family for 2 February. The family stayed on Today, because an older task (due 27
November, never ticked) was still open and Today did not look at later meetings.

## Decision
- A **follow-up date** is a booked meeting a staff member made, or an open task a staff member wrote, for today or later.
  Meetings a family books on Cal.com and tasks a rule makes do not count: no person decided to wait.
- While a family has one ahead, Do next leaves out: stuck, a new lead with no action, a parent's message from before the
  date was set, and tasks that were already due when it was set.
- Still shown: a message the parent sends after it was set, and any task written with or after it, or due on a later day.
- **The day before**, the family returns with a "Tomorrow" chip, ranked after today's tasks. A date set only today for
  tomorrow gets no reminder. **On the day**, a task shows as due and a phone call shows under Calls until a call is
  logged that day; campus visits and video calls are on the visits strip as before.
- Nothing is ticked, moved or deleted. If the day passes with nothing done, what was held back shows again.

## Consequences
- The dashboard's "Needs attention" reads the same lists, so it leaves these families out too. The Pipeline board still
  shows its days in stage.
- The automatic WhatsApp follow-ups are unchanged.
- No migration. Tests: src/admissions/lib/today-follow-up-date.test.ts.
