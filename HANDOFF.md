# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** Admit year follows joining date (ADR 0059) · **Model:** Opus 5.5
**Milestone:** M7 live for testing · **Branch:** claude/project-thread-u1xi6m

## State
- ADR 0059: Admit form's year follows the joining date (server refuses a mismatch); daycare-only pre-fills this year;
  "(note)" dropped from names. Cause: Anvit (joins 4 Jan 2027) and Mahika (daycare) handed over as 2027-28 on 21 Dec.
  No migration. Needs the manual deploy. Their console records are fixed on the console side.

## Previous session (ADR 0058, Report a problem)
- Bar button + dialog -> GitHub issue, picture in private bucket staff-report-shots (migration 136). Live needs:
  migration 136 hand-applied, GITHUB_REPORTS_TOKEN in Vercel, manual deploy.

## Previous session (ADR 0057, Referral card)
- Referral filter: works on live (shows Geet + Shlok/Ovee Bhagwat, the only 2 leads saved as Referral card). Cause of
  the complaint: Quick add offered only Walk-in / Phone call, so referred families were saved as Walk-in. Quick add now
  offers Referral card too, and the Source filter lists every active source incl. QR ones with no lead yet (ADR 0057). No migration. Needs the manual deploy. Wrongly-sourced leads: staff fix in panel.
- Live data flag (not changed): Geet is at Admitted but notes say the family took Vibgyor; should be Lost. No console
  handover sent yet. Needs staff/Nimish.

## Older (ADR 0054 amendments 3-4)
- Live needs, in order: migration 135 on the hosted DB (hand-applied, record in schema_migrations), then the manual deploy.

## Open
- Fees for a new child: since console ADR 0230 (PR 1599, live 14 Dec) the console raises them at the handover.
- m5-booking "claims at most 50" DB test is flaky (pre-existing).
