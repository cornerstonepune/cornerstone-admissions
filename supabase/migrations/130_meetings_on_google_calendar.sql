-- 130 — Every meeting goes on the admissions Google Calendar, with Lakshmi ma'am as a guest (ADR 0049).
-- The cron (src/admissions/lib/google-calendar.ts) writes each booked visit to the calendar once and takes it off when
-- it is cancelled or rescheduled. These columns are its memory of what it did; only the service role writes them.
--   gcal_event_id       the Google event (ours, or the one Cal.com made for its own booking)
--   gcal_owner          'ours' = the app made it and removes it; 'calcom' = Cal.com made it and removes it
--   gcal_synced_status  the visit status the calendar last matched (null: never written)
--   gcal_error          the last failure, shown in the server log and kept here; cleared on success

ALTER TABLE public.visits
  ADD COLUMN IF NOT EXISTS gcal_event_id text,
  ADD COLUMN IF NOT EXISTS gcal_owner text CHECK (gcal_owner IS NULL OR gcal_owner IN ('ours', 'calcom')),
  ADD COLUMN IF NOT EXISTS gcal_synced_status text,
  ADD COLUMN IF NOT EXISTS gcal_error text;

