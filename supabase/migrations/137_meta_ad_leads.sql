-- 137 — Instagram and Facebook ad forms (ADR 0061). One row per form a parent sends inside an ad, keyed by Meta's lead
-- id, so a delivery Meta repeats is one enquiry. It holds ids and progress only: the parent's answers go to
-- their chat (conversations.ad_enquiry) and a note, never here. A form makes a chat, not a lead: staff make the lead. Server only (service role): no signed-in user reads or writes it.
CREATE TABLE public.meta_leads (
  leadgen_id  text PRIMARY KEY CHECK (leadgen_id ~ '^[0-9]{1,30}$'),
  account_id  uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  form_id     text,
  ad_id       text,
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'working', 'done', 'no_phone')),
  tries       integer NOT NULL DEFAULT 0 CHECK (tries >= 0),
  claimed_at  timestamptz,
  contact_id  uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  reply_at    timestamptz, -- set BEFORE the first WhatsApp goes out, so a crash can never send it twice
  reply_error text, -- why it did not go out; 'sending' until the send is known to have worked
  last_error  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX meta_leads_open_idx ON public.meta_leads (claimed_at) WHERE status IN ('pending', 'working');
CREATE INDEX meta_leads_contact_idx ON public.meta_leads (contact_id, reply_at);

ALTER TABLE public.meta_leads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meta_leads FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.meta_leads TO service_role;

-- Takes leads to work on, each by one worker at a time (the webhook and the 5-minute cron may both ask). A failed one
-- waits longer after each try (5 minutes more each time, up to 6 hours) for up to 93 tries, about two weeks; one whose worker died is
-- taken again after 10 minutes. p_leadgen_id: only that one.
CREATE FUNCTION public.claim_meta_leads(p_leadgen_id text DEFAULT NULL, p_limit integer DEFAULT 10)
RETURNS SETOF public.meta_leads
LANGUAGE sql
SET search_path = public
AS $$
  UPDATE meta_leads m SET status = 'working', tries = m.tries + 1, claimed_at = now()
  WHERE m.leadgen_id IN (
    SELECT leadgen_id FROM meta_leads
    WHERE (p_leadgen_id IS NULL OR leadgen_id = p_leadgen_id)
      AND tries < 93
      AND ((status = 'pending' AND (claimed_at IS NULL OR claimed_at <= now() - least(tries * 5, 360) * interval '1 minute'))
        OR (status = 'working' AND claimed_at < now() - interval '10 minutes'))
    ORDER BY created_at LIMIT p_limit FOR UPDATE SKIP LOCKED)
  RETURNING m.*;
$$;

-- True once per lead, and once per family in 7 days: the caller then sends the first WhatsApp. The family's contact is
-- locked, so two forms sent in the same second get one message.
CREATE FUNCTION public.claim_meta_reply(p_leadgen_id text)
RETURNS boolean
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_contact uuid;
BEGIN
  SELECT c.id INTO v_contact FROM contacts c JOIN meta_leads m ON m.contact_id = c.id
    WHERE m.leadgen_id = p_leadgen_id FOR UPDATE OF c;
  IF v_contact IS NULL OR EXISTS (
    SELECT 1 FROM meta_leads WHERE contact_id = v_contact AND reply_at IS NOT NULL
      AND (leadgen_id = p_leadgen_id OR reply_at > now() - interval '7 days')
  ) THEN
    RETURN false;
  END IF;
  UPDATE meta_leads SET reply_at = now(), reply_error = 'sending' WHERE leadgen_id = p_leadgen_id;
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.claim_meta_leads(text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_meta_reply(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_meta_leads(text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_meta_reply(text) TO service_role;

-- The form behind a chat: when it was sent and the parent's answers (src/admissions/lib/ad-enquiry.ts). It marks the chat
-- as Instagram in the Inbox and fills in "Make this a lead".
ALTER TABLE public.conversations ADD COLUMN ad_enquiry jsonb
  CONSTRAINT conversations_ad_enquiry_check CHECK (ad_enquiry IS NULL OR (jsonb_typeof(ad_enquiry) = 'object' AND ad_enquiry ? 'at'));

-- The family with this number, made if new, and no lead (intake_lead always opens one). Same match as intake_lead: an
-- Indian number also finds a contact saved without 91. A family already with us is not changed.
CREATE FUNCTION public.ad_contact(p_account_id uuid, p_phone text, p_name text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_contact uuid;
BEGIN
  IF p_phone IS NULL OR p_phone !~ '^[0-9]{8,15}$' THEN
    RAISE EXCEPTION 'A phone number is needed' USING ERRCODE = '22023';
  END IF;
  SELECT id INTO v_contact FROM contacts
    WHERE account_id = p_account_id
      AND phone_normalized IN (p_phone, CASE WHEN p_phone ~ '^91[0-9]{10}$' THEN substr(p_phone, 3) END)
    ORDER BY phone_normalized = p_phone DESC LIMIT 1;
  IF v_contact IS NULL THEN
    BEGIN
      INSERT INTO contacts (user_id, account_id, phone, name)
        SELECT owner_user_id, id, '+' || p_phone, nullif(p_name, '') FROM accounts WHERE id = p_account_id
        RETURNING id INTO v_contact;
    EXCEPTION WHEN unique_violation THEN
      SELECT id INTO v_contact FROM contacts WHERE account_id = p_account_id AND phone_normalized = p_phone;
    END;
  END IF;
  RETURN v_contact;
END $$;
REVOKE ALL ON FUNCTION public.ad_contact(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ad_contact(uuid, text, text) TO service_role;

-- An ad form we could not turn into a family (no usable phone, or Meta won't let us read it) is told to staff, and so is a family from an ad who asks for a call back.
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_type_check CHECK (type IN ('conversation_assigned', 'repeat_family', 'ad_form_problem', 'call_back'));
