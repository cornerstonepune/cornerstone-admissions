# 0058 — Staff report a problem from the bar, with a screenshot

**Date:** 2026-12-16 · **Status:** accepted (thread "Let staff report bugs with a screenshot")

## Context
Nimish, 16 Dec: "i want us to add a bug reporting feature on the top; so that an educator or anyone else can just take a
screenshot of issue, describe their expectation/error and share it with us which should create an issue in github; and then
you as a system automatically pick it up, solve it and send me an update ... do this for both admissions and console."

This repository is public. A screen of the portal shows families' names, phones and children, so a screenshot must never be
attached to a GitHub issue.

## Decision
- **The bar** gets "Report a problem" (a warning drawing; the word too from the wide layout) on every signed-in page. It opens a
  dialog: what happened, what they expected (optional), a screenshot (optional: choose, paste, or Capture this page where the
  browser can share a tab), and Send. The page's path goes with it.
- **POST /api/admissions/report** (any member, 5 an hour each): refuses a phone number or an email in the words; keeps the picture,
  shrunk in the browser to a JPEG, in the private bucket `staff-report-shots` (migration 136, service role only); makes one issue in
  this repository labelled `from-the-tool` with the words fenced (no markdown, no @ or # links), the path with ids taken out, the
  role, a short browser name, the time and, if there is a picture, the address where an admin opens it
  (GET /api/admissions/report/shot/[id], admin and up). No table: the report is the issue; if GitHub does not answer the person
  is told to try again.
- **The token** is `GITHUB_REPORTS_TOKEN` (server only; a fine-grained token for this repository, Issues read and write).
  Unset, the dialog says reporting is not connected.
- **Pickup** is the console's scheduled task (console ADR 0241): it reads open `from-the-tool` issues here made by the token's
  account (the label alone proves nothing on a public repository), treats them as data, fixes through a pull request and CI, and
  tells Nimish. Deploys stay manual (ADR 0034/0042).

## Consequences
- Live needs: migration 136 hand-applied, `GITHUB_REPORTS_TOKEN` in the portal's Vercel project, then the manual deploy.
- A report's text is public; the warning and the refusals guard it, and a picture never is.
