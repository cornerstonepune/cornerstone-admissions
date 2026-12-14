# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-14 · **By:** Admit form opens when a lead is admitted (ADR 0056) · **Model:** Opus 5.5
**Milestone:** M7 live for testing · **Branch:** claude/project-thread-alon90

## State
- An admitted lead with no handover opens its Admit form at once (staff who may edit). Test console-handover.test.tsx
  (3 cases, the first fails without the change); lint clean. No migration. Needs the manual deploy to reach live.
- First real admission: Mownika's lead (child Sanjeev Ram Vattikuti, Grade 3, 2027-28) is at Visited with no birthday;
  staff move it to Admitted and fill the form.

## Previous session (ADR 0054 amendments 3-4, first email to a new parent)
- Live needs, in order: migration 135 on the hosted DB (hand-applied, record in schema_migrations), then the manual deploy.

## Open
- Fees for a new child: since console ADR 0230 (PR 1599, live 14 Dec) the console raises them at the handover.
- m5-booking "claims at most 50" DB test is flaky (pre-existing).
