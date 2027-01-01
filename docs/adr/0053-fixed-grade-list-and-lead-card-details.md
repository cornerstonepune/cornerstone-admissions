# ADR 0053 · One fixed grade list; lead cards show only what fits, the rest behind (i)

Date: 2026-12-11 · Status: accepted (Nimish, live review of /pipelines)

## Context
Grades were free text (import sheet, website booking, WhatsApp intake, lead edit), so the board's grade filter listed
"1" and "Grade 1", "Jr KG" and "K1", "Playgroup + Daycare". Lead cards cut names and parents mid-word. "Stuck only"
was one checkbox; Nimish wants time-in-stage filters.

## Decision
- **Grades are Daycare, PG, Nursery, K1, K2, Grade 1 to Grade 5, and nothing else** (`src/admissions/lib/grades.ts`).
  The lead edit form picks from the list; the edit API, the import and every intake store only these. `toGrade` maps
  old words (Jr KG/LKG to K1, Sr KG/UKG to K2, Playgroup to PG, "1"/G1/Class 1 to Grade 1); a word it can't map (e.g.
  "Playgroup + Daycare") is shown as typed until a person sets it. Screens read grades through `gradeLabel`, so they show
  the school's words before the stored data is cleaned. The cleanup of stored grades is a migration that waits for
  Nimish's OK on the mapping (live data).
- **A lead card shows only what fits whole:** the child's name (up to two lines, never cut), the grade chip, the campus
  in its colour and days in stage (amber chip when past its stage's limit). Parent, source, dates and the stuck limit sit
  behind an (i) popover, formatted in the same colours. No "Admitted" chip in the Admitted column. A lead with no child
  name reads "<parent>'s child", in muted italics.
- **Time in stage is filter tags with counts** (console pattern): All, Stuck (past the stage's limit), 7+ days, 2+ weeks,
  1+ month. The amber "stuck" button leaves the numbers line.

## Consequences
- Tests that pinned free-text grades now pin the list (pipeline-filter, calcom intake: "Jr KG" is stored as K1).
- Adding a grade (e.g. Grade 6) is a one-line change to `GRADES` plus this ADR's list.

## Addendum, 11 Dec: daycare beside the grade
Nimish: families can take any grade plus daycare. Daycare is a yes/no on the lead (`leads.daycare`, migration 131),
not a grade value; "Daycare" stays a grade for children who only come to daycare. A typed "<grade> + Daycare" is split
(`splitDaycare`): intake sets daycare on the lead; the sheet import keeps the grade (daycare by hand, its RPC has no
daycare field). Migration 130 also cleans the stored grades by the mapping above. The board has a "With daycare" tag;
the card shows "+ Daycare"; the edit form has "Also wants daycare".

## Addendum, 1 Jan 2027: "Grade 6 and above"
The Instagram form offers "Grades 6 and above" on purpose, to see how many families want it (Nimish). It is now a choice in
the list, so staff can record it on a lead; the Admit form doesn't offer it and the server refuses it, as the school doesn't
run those grades yet. Most ad families never become leads (ADR 0061), so Insights has **Grades families ask about**: each
family once per group (Playgroup to K2, Grades 1 to 5, Grade 6 and above), from its leads' grades, or its ad form when no
lead says one. It shows across all campuses only. A chat keeps the latest form, so a second form on the same number replaces
the first in this count.
