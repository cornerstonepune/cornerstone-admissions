-- 134 — An admitted child handed over to the school console (ADR 0055).
--
-- One row per admitted lead: the Admit form as staff filled it, and how the handover to the console went. The portal's
-- server writes it (service role) after checking the caller can see the lead and is agent or up; staff read it on the lead
-- panel. The 5-minute cron retries a pending row; a row the console refused (its reason in last_error) waits for staff to
-- correct the form. Sent is final: the console keeps its own record from then on.

CREATE TABLE public.console_handovers (
  lead_id            uuid PRIMARY KEY REFERENCES public.leads(id) ON DELETE CASCADE,
  account_id         uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  form               jsonb NOT NULL,
  status             text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'refused')),
  tries              integer NOT NULL DEFAULT 0 CHECK (tries >= 0),
  last_error         text,
  result             jsonb,
  requested_by       uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  requested_by_email text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  sent_at            timestamptz,
  CONSTRAINT console_handovers_sent_has_time CHECK ((status = 'sent') = (sent_at IS NOT NULL))
);

CREATE INDEX console_handovers_pending_idx ON public.console_handovers (updated_at) WHERE status = 'pending';

-- A handover belongs to its lead's account, and only an admitted lead is handed over.
CREATE FUNCTION public.check_console_handover() RETURNS trigger
  LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.leads l WHERE l.id = NEW.lead_id AND l.account_id = NEW.account_id AND l.admitted_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Only an admitted lead of this account is handed to the console' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'sent' AND NEW.form IS DISTINCT FROM OLD.form THEN
    RAISE EXCEPTION 'This child is already in the console: change it there' USING ERRCODE = '23514';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER console_handovers_check BEFORE INSERT OR UPDATE ON public.console_handovers
  FOR EACH ROW EXECUTE FUNCTION public.check_console_handover();

ALTER TABLE public.console_handovers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.console_handovers FROM anon, authenticated;
GRANT SELECT ON public.console_handovers TO authenticated;
GRANT ALL ON public.console_handovers TO service_role;

CREATE POLICY console_handovers_select ON public.console_handovers FOR SELECT TO authenticated
  USING (public.is_account_member(account_id));
