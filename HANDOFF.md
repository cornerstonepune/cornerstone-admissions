# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-14 · **By:** Compose first email to a new parent (ADR 0054 amendments 3-4) · **Model:** Opus 5.5
**Milestone:** M7 live for testing · **Branch:** claude/project-thread-k01ksc

## State
- First email to a family who never wrote: Inbox › New message (was New chat) › pick family › Email. With no email on
  file the composer asks for it; `/api/admissions/email/send` takes `to` only then, sends, and saves it to the family.
- Unit tests: send route (3 new cases) and EmailComposer (address case) pass; typecheck and lint clean.
- Amendment 4: second parent's email (`contacts.email2`, migration 135), sync files mail from either parent, composer
  sends one email to both (each removable; only addresses saved on the family). DB tests 305/305, unit tests pass.
- Live needs, in order: migration 135 on the hosted DB (hand-applied, record in schema_migrations), then the manual deploy.

## Previous session (ADR 0055, admitted-child handover)
- Console handover LIVE 12 Dec (console PR 1565, portal PR 145). First real Admit not yet verified.

## Open
- Fees for a new child: the console raises them with `engine fees raise <year>` (idempotent); not automatic.
- m5-booking "claims at most 50" DB test is flaky (pre-existing).
