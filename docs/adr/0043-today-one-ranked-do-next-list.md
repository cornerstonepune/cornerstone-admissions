# 0043 — Today is one ranked "Do next" list

**Date:** 2026-12-06 · **Status:** accepted (Nimish, in chat: Today had become useless — a stat strip and four long tables;
Lakshmi needs "simple 3–4 things"). Updates 0028 §6–7 for the screen only.

## Decision
- **One list, not four.** The Call now and Stuck tables become one ranked **Do next** list (GLOSSARY). Each row: a verb
  with its icon, the family and parent, a one-line why, and an age or overdue chip. The row opens the lead panel.
- **Rank** (`rankNext`, `src/admissions/lib/today.ts`): parent wrote with no reply (longest waiting first) > call tasks
  overdue from before today (oldest first) > untouched new leads (oldest first) > call tasks due today (earliest first) >
  stuck (furthest over the limit first). A family shows once, at its most urgent row.
- **Reply is owed at once.** A parent who wrote last with no staff reply, call or stage move since is on the list from
  the moment they write, not only after the untouched alert's hours; past those hours the chip turns red. Untouched,
  as 0028 §6 defines it, is unchanged (the `calls` list and the dashboard still use it).
- **Verb:** parent wrote → Reply; untouched new lead → Call; call task → Email when its notes mention email, mail or
  send, else Call; stuck → Nudge. A rule's task reads "Rule: <label>"; a task with notes reads its notes.
- **Screen:** top five, "Show all (N)" expands in place. One quiet line ("8 to do · 2 visits today · 3 done") replaces
  the stat cards; today's visits are one line of time + family; calls done today are folded under "N done today".
  Nothing waiting: "Nothing waiting. New enquiries will show here."

## Consequences
- The API answers a new `next` field beside the old lists; the dashboard keeps reading `calls` and `stuck`.
- "Follow up" is not a verb yet: no item maps to it. Add a rule here if one should.
