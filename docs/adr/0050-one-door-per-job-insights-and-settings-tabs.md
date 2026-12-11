# ADR 0050 · One menu door per job: Insights and Settings, their pages as tabs

Date: 2026-12-11 · Status: proposed (Nimish asked for it; waits for his look at the mock)

## Context
The rail had 12 doors in three groups; Nimish: "the menu shouldn't look so long and heavy", Report and Dashboard
belong together, and Admissions, Flows, Rules and Account should sit under one Settings entry.

## Decision
- The rail is eight doors: Today, Calendar, Inbox, Pipeline, Parents, Alerts, **Insights**, **Settings**.
- **Insights** (/dashboard) has two tabs: This week (the dashboard) and By period (the report, /report). Both pages are
  titled Insights. A door has `also` paths, so it is lit on every page behind it.
- **Settings** (owners and admins, as before) has four tabs: Admissions (/admissions-settings), Flows, Rules
  (/automations) and Account (/settings). Addresses do not change, so links and bookmarks keep working.
- `SectionTabs` (src/admissions/components/section-tabs.tsx, `.b-tabs` in blocks.css) draws the tabs, as the
  console's /fees does.

## Consequences
- frame.test pins one Settings door lit on each settings page (was: Admissions settings and Account settings doors).
- A later pass may fold the two Insights tabs into one page; the tabs keep the report's period filter separate for now.
