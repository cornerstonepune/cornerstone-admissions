# 0045 — The menu hides until hovered; Today is four cards by what it takes

**Date:** 2026-12-06 · **Status:** accepted (Nimish, in chat, after seeing the 6 Dec release on his laptop: the menu should
stay hidden and show on hover, not sit there folded; box sizes were inconsistent; Today had become "so dry"; there was
always a scroll because of the menu). Replaces the fold of 0014 §3 / PR #118; updates 0043 for the screen only.

## Decision
- **Menu (from 701 px):** only a slim dark strip (`--space-3` wide) sits beside the page. The full menu slides out *over*
  the page while the pointer is on the strip or the menu, or while a door has keyboard focus, and slides back a moment
  after the pointer leaves. No fold button, nothing kept in localStorage. Doors are 32 px rows on wide screens so all
  twelve fit a laptop window without a scrollbar. Phones keep the drawer from the bar's Menu button (unchanged).
- **Dashboard tiles:** all six the same size; the number and its label on one line; the yardstick wraps inside the tile
  (a coloured note, `StatusNote`, instead of a chip that could not wrap). Needs attention rows are two short lines.
- **Today:** the ranked Do next list (0043, ranking unchanged) is split by its verb into four cards side by side: Reply to
  parents, Calls, Emails to send, Stuck. Each card has its colour, icon and count, shows its first four (most urgent
  first) and the rest on demand; an empty card says so. Counts sit on the title line; today's visits on a strip above.

## Why
- The fold left a permanent icon column and a menu taller than a laptop window: two scrollbars on every page.
- Fixed-width chips in six equal tiles pushed the Dashboard sideways at 1280 px.
- One long list read as a dump; four short cards answer "who do I call, who do I write to, who is stuck" at a glance and
  fit one screen.

## Checked
At 1280 × 598 (Nimish's Chrome window): no page scrolls sideways or past the window (dashboard, report, pipelines,
calendar, parents, inbox, notifications, today, admissions settings).
