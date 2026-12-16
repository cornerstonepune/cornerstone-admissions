# 0057 — Quick add offers Referral card

**Date:** 2026-12-16 · **Status:** accepted (thread "Fix referral filter on admissions page")

## Context
Nimish, 16 Dec: Akanksha filtered the Pipeline by "Referral card" and did not see families Lakshmi had marked as
referred. Checked on live (read only): the filter works and shows the 2 leads saved with source Referral card (Geet,
Shlok and Ovee Bhagwat). No other lead, note, tag, custom field or call log marks a referral. Quick add, where staff
note a new family, offered only Walk-in and Phone call (Walk-in pre-picked), so a referred family added there was saved
as Walk-in unless staff changed the source later in the lead panel (Yakshita Kapoor, "sibling of our existing student",
is saved as Walk-in).

## Decision
- Quick add offers Walk-in, Phone call and Referral card.
- The Pipeline's Source filter lists every active source from settings, not only those some lead already has, so each
  of the 6 QR sources (Neev QR, Gurukul QR, Events, Referral card, Instagram and Facebook, Website) can be picked.
  Matching is unchanged (the lead's saved source).

## Consequences
- Leads already saved under the wrong source need staff to fix the source in the lead panel (Edit); no data is changed
  by this ADR.
- Tests: src/app/api/admissions/intake/route.test.ts ("a family someone referred ..."),
  src/admissions/lib/pipeline-filter.test.ts ("lists every active source ...").
