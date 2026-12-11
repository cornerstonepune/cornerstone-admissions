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


-- Staff may update visits under RLS (101), but never these columns: an edited event id or owner could make the cron
-- delete another event. Any change from a signed-in or anonymous caller is put back.
CREATE OR REPLACE FUNCTION public.visits_keep_gcal() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    NEW.gcal_event_id := OLD.gcal_event_id;
    NEW.gcal_owner := OLD.gcal_owner;
    NEW.gcal_synced_status := OLD.gcal_synced_status;
    NEW.gcal_error := OLD.gcal_error;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS visits_keep_gcal ON public.visits;
CREATE TRIGGER visits_keep_gcal BEFORE UPDATE ON public.visits FOR EACH ROW EXECUTE FUNCTION public.visits_keep_gcal();
REVOKE ALL ON FUNCTION public.visits_keep_gcal() FROM PUBLIC, anon, authenticated;

-- An insert can't set them either.
CREATE OR REPLACE FUNCTION public.visits_set_created_by() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.created_by := auth.uid();
  IF current_user IN ('authenticated', 'anon') THEN
    NEW.gcal_event_id := NULL;
    NEW.gcal_owner := NULL;
    NEW.gcal_synced_status := NULL;
    NEW.gcal_error := NULL;
  END IF;
  RETURN NEW;
END $$;
