# ADR 0050 · One menu door per job: Insights and Settings, their pages as tabs

Date: 2026-12-11 · Status: accepted (Nimish, 11 Dec: "go")

## Context
The rail had 12 doors in three groups; Nimish: "the menu shouldn't look so long and heavy", Report and Dashboard
belong together, and Admissions, Flows, Rules and Account should sit under one Settings entry.

## Decision
- The rail is eight doors: Today, Calendar, Inbox, Pipeline, Parents, Alerts, **Insights**, **Settings**.
- **Insights** (/dashboard) is ONE page, no tabs (Nimish: "no need for separate tabs"): the week's figures and the
  families to act on, then "Over time" with the period switch (30 days, 90 days, this year) and campus, driving the
  funnel, trend, source, grade, campus, days per stage and lost reasons; then counsellors. /report redirects here.
  The dashboard's own funnel, weekly chart and campus split are dropped (the period view has them).
- **Settings** (owners and admins, as before) has four tabs: Admissions (/admissions-settings), Flows, Rules
  (/automations) and Account (/settings). Addresses do not change, so links and bookmarks keep working.
- `SectionTabs` (src/admissions/components/section-tabs.tsx, `.b-tabs` in blocks.css) draws the tabs, as the
  console's /fees does.

## Consequences
- frame.test pins one Settings door lit on each settings page (was: Admissions settings and Account settings doors).
