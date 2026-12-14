# 0056 — The Admit form opens as soon as a lead is admitted

**Date:** 2026-12-14 · **Status:** accepted (Nimish, 14 Dec: "the moment the child is changed to admitted ... the form
should open up. Lakshmi ma'am should fill the form and then save the entry, so that ... the mandatory fields that are
required to create a child profile and a family profile are filled in beforehand itself")

## Context
ADR 0055 put the Admit form behind a "Send to console" button on an admitted lead's panel. Nothing prompted staff to
press it, and no real lead has been sent yet.

## Decision
- An admitted lead with no handover opens its Admit form at once, prefilled, for staff who may edit the lead
  (`ConsoleHandover`, on load). Viewers and leads already sent or waiting see no open form, as before.
- The form already refuses to send without what the console needs (ADR 0055): child's first and last name, birthday,
  school year, grade, campus when the grade runs at both, one parent with a first name and a mobile.
- Send reaches the console at once (one HTTPS call); if the console cannot be reached it waits and the 5-minute cron
  retries. The console makes the family and, since console ADR 0230, raises the year's fee in the same step.

## Consequences
- Cancel closes the form; it opens again the next time the lead's panel is opened, until the child is sent.
- Test: src/admissions/components/console-handover.test.tsx.
