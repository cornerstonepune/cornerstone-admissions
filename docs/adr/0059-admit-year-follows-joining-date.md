# 0059 — The Admit form's school year follows the joining date

**Date:** 2026-12-21 · **Status:** accepted (thread "Fix admitted children not reaching console")

## Context
Lakshmi, 21 Dec, two admitted children "not in the console". Checked on live (read only): both handovers were sent and
the console made both children (`made: true`), but each was placed in 2027-28, because the form pre-picks next year:
- Anvit Chandrayan, K1 Gurukul, joining date 4 Jan 2027, sent as 2027-28. 4 Jan 2027 is in 2026-27 (April to March),
  so the console raised next year's K1 fee and placed him nowhere this year.
- Mahika, daycare only, no joining date, sent as 2027-28. Daycare runs all year; she starts in January. A daycare-only
  child placed only next year shows on no console list this year.
Also: "Swapnil Singh(old parent)" was split into first "Swapnil Singh", surname "parent)".

## Decision
- A joining date decides the year: choosing a date sets "Joins in" to the school year it falls in, and the server
  refuses a form whose joining date is outside the year sent ("falls in 2026-27, not 2027-28").
- A daycare-only lead is pre-filled for this school year (a grade place still pre-fills next year).
- A note in brackets in a contact's name is dropped when it is split into first name and surname.
- The joining date stays optional.

## Consequences
- Children already handed over in the wrong year are corrected in the console, not here (no portal data changes).
- Tests: src/admissions/lib/admit-form.test.ts.
