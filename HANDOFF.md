# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2027-01-01 · **By:** Instagram ad forms · **Model:** Opus 5.6
**Milestone:** M7 live for testing · **Branch:** claude/project-thread-2d3wux

## State (ADR 0061, Instagram ad forms)
- An Instagram/Facebook ad form opens an Inbox chat (no lead) and sends template `ad_enquiry_received` once. Staff press
  Make this a lead in the chat; the button is in every chat with no lead. Inbox: Instagram tag, No lead yet filter.
- LIVE and connected 1 Jan: Nimish's own test form reached the Inbox and the WhatsApp was delivered (9 seconds).
- This PR: "Grade 6 and above" in the grade list (not in the Admit form) and Insights → Grades families ask about, counting
  ad families with no lead too (ADR 0053 addendum); form answers in plain words, which also fixes the campus guess; a
  clearer line for parents who never wrote. No migration. Needs the manual deploy.
- Not loaded: about 50 forms sent before 1 Jan (Meta Leads Centre has them). Needs Nimish's yes; never message them.

## Previous session (library updates)
- Five Dependabot updates in one PR (tailwind-merge, shadcn, next-intl, lucide-react, postgres/prettier). Replaces 150, 151, 152,
  153, 158. No screen or data change. Needs the manual deploy.

## Previous session (ADR 0060, Follow-up date)
- ADR 0060: a meeting staff book or a task they write for a later day takes the family off Today until the day before
  (a "Tomorrow" row), then the day itself. A parent's new message still shows at once. No migration. Needs the manual deploy.

## Previous session (ADR 0059, Admit year)
- Admit form's year follows the joining date (server refuses a mismatch). No migration. Needs the manual deploy.

## Previous session (ADR 0058, Report a problem)
- Bar button + dialog -> GitHub issue, picture in private bucket staff-report-shots (migration 136). Live needs:
  GITHUB_REPORTS_TOKEN in Vercel (still missing 30 Dec), then a redeploy.

## Previous session (ADR 0057, Referral card)
- Referral filter: works on live (shows Geet + Shlok/Ovee Bhagwat, the only 2 leads saved as Referral card). Cause of
  the complaint: Quick add offered only Walk-in / Phone call, so referred families were saved as Walk-in. Quick add now
  offers Referral card too, and the Source filter lists every active source incl. QR ones with no lead yet (ADR 0057). No migration. Needs the manual deploy. Wrongly-sourced leads: staff fix in panel.
- Live data flag (not changed): Geet is at Admitted but notes say the family took Vibgyor; should be Lost. No console
  handover sent yet. Needs staff/Nimish.

## Open
- Families who book on Cal.com and never wrote on WhatsApp get no visit confirmation or reminders (sendTemplate needs a chat).
- Fees for a new child: since console ADR 0230 (PR 1599, live 14 Dec) the console raises them at the handover.
- m5-booking "claims at most 50" DB test is flaky (pre-existing).
