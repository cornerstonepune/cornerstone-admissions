# 0049 — Every meeting on the admissions Google Calendar, with Lakshmi ma'am as a guest

**Date:** 2026-12-11 · **Status:** accepted (Nimish, in chat: "go ahead and make the required changes so that nothing is missed")

## Context
Nimish asked that every admissions meeting reaches the admissions calendar and Lakshmi ma'am's calendar, to stop
double booking. Checked 11 Dec on the live calendars: admissions@'s calendar held only Cal.com bookings made after
Cal.com moved to admissions@ (one event, 18 Dec). The 6 meetings staff set in the app and 3 earlier Cal.com bookings
were on no calendar; the app never called Google. Lakshmi ma'am also books visits straight into her own calendar
(lakshmi@), which neither the app nor Cal.com sees. Every app path that makes a meeting (Cal.com webhook, a logged
call, "Log what happened", an approved Claude suggestion from a recording or note) writes a `visits` row (ADR 0040,
0044), so reading `visits` covers them all.

## Decision
- **The automations cron writes each upcoming booked meeting to the admissions calendar** (`runCalendarSync`,
  src/admissions/lib/google-calendar.ts), 25 a run, rows that failed before last (so they never block new ones). Past
  meetings are not written (no invites for what already happened). Each row is claimed with a conditional update
  first (`gcal_synced_status` null → `writing`), so overlapping runs never write it twice; a failure puts it back. Guests from `MEETING_GUESTS` (Lakshmi ma'am:
  lakshmi@cornerstoneschool.in) are on every event. The parent is never added by us; Cal.com invites parents itself.
- **Cal.com's own events are not duplicated.** For a Cal.com booking the cron waits 10 minutes, then looks for an event
  at exactly that start time on the calendar whose description is Cal.com's ("What:" … "Who:"); a hand-made event at
  the same time is never touched. One found: the guests are added to it (`sendUpdates=none`, so the parent
  gets no update email), owner `calcom`, and Cal.com keeps removing it on cancel. None (a booking from before the move)
  or two (can't tell which): our own event.
- **Our own events** carry a private extended property with the visit id, are created with `sendUpdates=all` (the
  guest gets the invite email; only guests are on them), and are deleted when the visit is cancelled or rescheduled. A
  run whose stamp failed finds its event by that property next time, so nothing is written twice.
- **State on `visits`** (migration 130): `gcal_event_id`, `gcal_owner`, `gcal_synced_status`, `gcal_error`. A failure is
  logged and stored, and the row is tried again next run. Staff can update visits under RLS (101), so triggers put
  these columns back on any insert or update by `authenticated`/`anon`: otherwise an agent could point the cron at
  another event and have it deleted (found by the independent review).
- **Auth: a Google service account with domain-wide delegation** acting as admissions@ (scope `calendar.events`), key
  in `GOOGLE_SERVICE_ACCOUNT_JSON`, calendar in `ADMISSIONS_CALENDAR_ID`. No OAuth screen, no token to refresh or
  store. Unset: the sync does nothing.

## Considered
- Sharing the admissions calendar with Lakshmi ma'am only: she'd see it, but the app's own meetings still weren't on
  any calendar, so Cal.com could double book them.
- Creating app meetings through Cal.com's API: Cal.com would email the parent and call our webhook back, a loop.
- OAuth as admissions@: a consent screen, a refresh token to store and a client to keep alive, for the same result.

## Not done
- Lakshmi ma'am's own calendar into the app. Her visits booked in Google stay outside the app. Cal.com blocks them only
  if her calendar is shared with admissions@ and ticked "check for conflicts" in Cal.com (setup doc, step 4).
- A run that dies between claim and stamp leaves the row `writing`; it is not retried (clear the column by hand).
- Changing a meeting's time in the app (there is no such action; a reschedule is a new row).
- Unverified until live: that a guest added with `sendUpdates=none` shows on her calendar (Google normally adds it for
  a same-domain guest), and that the delegation is allowed by the Workspace's Google Cloud org policy.
