# 0055 — An admitted child is handed to the school console

**Date:** 2026-12-12 · **Status:** accepted (Nimish, decision card "Build the admitted-child handoff without merging the databases?" → Handoff now, merge later)

## Context
When a lead reaches Admitted, the office types the family into the school console again. Nimish (12 Dec): an admitted
child's console account should be made automatically, with all required details. He first asked to merge this app's
Supabase project into the console's (saving one Micro compute, about $10 a month); he chose the handover now and to
look at the merge again in a month. Live, 12 Dec: all 9 admitted leads have no birthday, 15 leads have a one-word child
name, and every lead has one parent: the lead alone is not enough to make a console record without duplicates.

## Decision
- **An Admit form on the lead panel of an Admitted lead** (agent and up): child's first name, surname, birthday,
  school year joined (this or the next), grade (the fixed list, ADR 0053), campus (required for Nursery and K1, which
  run at both), daycare, optional joining date, one to three parents (name, mobile, email, relation). Prefilled from
  the lead; the name splits on its last word.
- **Stored, then sent.** `console_handovers` (migration 134), one row per lead, written only by the server (service
  role) after the caller's RLS read of the lead; members read it. Only an admitted lead of the same account; a sent
  form is final (change it in the console).
- **The console's one route** `POST {CONSOLE_ENGINE_URL}/admissions/admit` with `X-Admissions-Key`
  (`CONSOLE_ADMISSIONS_KEY`), which opens nothing else in the console (console ADR 0219). The console runs it once per
  lead id, so a retry is always safe. 200 = in the console (its ids and doubt reasons are kept); 422 = the console
  refused the form, its reason is shown and staff correct and resend; anything else stays pending and the 5-minute cron
  retries it (up to 50 tries).
- **One account.** `CONSOLE_ACCOUNT_ID` names the one portal account whose admissions are the school's; other accounts
  are refused (403) and the cron sends only that account's rows. The console's answer `already` (it had this lead from
  an earlier send) is shown: changes since then are made in the console.
- The console never adds a parent to a family it already has (console ADR 0219 item 3a): such a parent is listed for its
  office as "parent to confirm".
- The console decides family, siblings and duplicates by its own rules; doubts go on its office's exceptions list.
  Nothing is sent to a parent and no money is written.

## Exception to the isolation rule
CLAUDE.md forbids referencing other Cornerstone repos. This is a contract over HTTPS, not shared code: the portal knows
one URL, one header and one JSON body. Nothing is imported or copied from the console's repository.

## Consequences
- Live needs migration 134, and in Vercel: `CONSOLE_ENGINE_URL`, `CONSOLE_ADMISSIONS_KEY` (same value as the console's
  `ADMISSIONS_KEY`), `CONSOLE_ACCOUNT_ID`. Without them the form saves and waits ("Sending").
- Tests: src/admissions/lib/admit-form.test.ts, console-handover.test.ts, the route test, tests/db/console-handovers.test.ts.
