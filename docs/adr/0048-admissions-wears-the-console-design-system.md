# 0048: Admissions wears the console's design system, copied by value

**Date:** 2026-12-11 · **Status:** accepted (Nimish, in chat: "keep the admissions bit separate, but get the UI consistent")

## Context
On 10 Dec the Cornerstone console replaced its look with one UX kit (its ADR 0213, the Uptimo look): white ground, navy
main action, Inter type on a 13/14/15/17/18/26 px scale, embossed tables (a grey tray of raised white cells, bold ink
headings), eight typed action kinds each with one icon colour, filter tags with counts over one table, grade chips in
the school's stage colours. Every console page now scores 12/12 on its 12-principle probe. Admissions still wore the
25 Nov copy (ADR 0003: clay action, basalt bar, Source Serif titles), so the two apps a school office uses side by side
looked like two products.

## Decision
- **Admissions stays a separate app** (own repo, own Supabase, own process). Nothing is imported from the console and
  no other repo is opened: the values were read from the live console's stylesheet (11 Dec) and the project's shared
  UX samples, then written here by hand.
- **`design/tokens.css` takes the console's values** under the same token names (ADR 0003 named them; only values
  change). New names come with it: `ink-faint`, `stage-*`, `font-num`, `text-secondary`, `text-figure`, `shadow-tile`,
  `glass`, `scrim`, `series-*`, `chart-*`. Fonts: Inter (words) and Geist (figures) through next/font; no serif.
- **`src/admissions/styles/blocks.css` is the kit**, with the console's class names so the two read as one family:
  `table.grid` (+ `.list` phone cards, lane rows), `.b-act` + `data-action` kinds, `.b-seg` filter tags, `.b-stats`,
  `.b-gchip`, `.b-sec`. The shared `Table` component draws `table.grid list`, so every list gets the embossed look.
- **The goal is measured:** every admissions page scores 12/12 on the console's UX probe at 1440 and 390 px on live,
  or is listed as an exception by its nature (page, principle, one-line reason).
- **Framing: X-Frame-Options SAMEORIGIN and `frame-ancestors 'self'`** (were DENY/'none') so the probe can draw a
  page at 390 px inside our own page. Other sites still cannot frame admissions.
- Today's four cards become one lane table (Reply, Calls, Emails, Stuck), as the console's My day did.

## Consequences
- ADR 0003's values and fonts are superseded; its rule (tokens by name, never by value) stands.
  `design/platform/` stays as the frozen 25 Nov reference and is not the source any more.
- The two apps can drift again. When the console changes its kit, a session copies the new values here with an ADR.
- The tests that pinned Source Serif/Sans now pin Inter/Geist.

## Addendum, 11 Dec (after Nimish's review of live /dashboard)
- The menu is a steady labelled rail beside the page from 701 px (supersedes ADR 0045's hover strip, which slid over
  the page and cut titles). The logo is the colour lockup at a readable size.
- His summary rule applies to the dashboard: no stat boxes in rows, no side-by-side tables. One compact pill row only
  for figures that are not a filter (as console /fees does); every list is ONE full-width table with filter tags and
  counts. The campus split is a table, not cards.
- Colour sits on the status chip only, graded: amber when waiting, red from 2 days (48 h). Rows are never tinted.
- One fact per column: the child's grade is its own column with the stage chip; the parent is the second line.
- Phone cards drop empty cells, and long text takes the card's full width.
