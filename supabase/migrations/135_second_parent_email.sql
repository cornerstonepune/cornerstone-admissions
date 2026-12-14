-- 135 — A second parent's email on the family (ADR 0054 amendment 4).
--
-- Families have two parents and want both on an email. contacts.email stays the first parent's; email2 is the second's.
-- Mail from either address files into the family's thread (the sync looks at both), and staff can send one email to both.
-- An additive, nullable column on wacrm's contacts table: the one exception to "upstream tables untouched" (ADR 0009),
-- because the address belongs to the parent record every email path already reads.

ALTER TABLE public.contacts ADD COLUMN email2 text CHECK (email2 IS NULL OR length(email2) <= 254);

-- link_email_sender (migration 133) now also saves a linked address as the second parent's when the first is taken.
CREATE OR REPLACE FUNCTION public.link_email_sender(p_from_email text, p_contact_id uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_email text := lower(btrim(p_from_email));
  v_account uuid;
  v_conv uuid;
BEGIN
  SELECT account_id INTO v_account FROM public.contacts WHERE id = p_contact_id;
  IF v_account IS NULL OR NOT public.is_account_member(v_account, 'agent') THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF v_email IS NULL OR v_email = '' THEN
    RAISE EXCEPTION 'No email address' USING ERRCODE = '22023';
  END IF;

  -- the first parent's address when the family has none, else the second parent's when that is empty (migration 135)
  UPDATE public.contacts SET email = v_email
  WHERE id = p_contact_id AND (email IS NULL OR btrim(email) = '');
  UPDATE public.contacts SET email2 = v_email
  WHERE id = p_contact_id AND lower(btrim(email)) <> v_email AND (email2 IS NULL OR btrim(email2) = '');

  SELECT id INTO v_conv FROM public.conversations
  WHERE account_id = v_account AND contact_id = p_contact_id ORDER BY created_at LIMIT 1;
  IF v_conv IS NULL THEN
    INSERT INTO public.conversations (account_id, user_id, contact_id)
    VALUES (v_account, auth.uid(), p_contact_id)
    ON CONFLICT DO NOTHING
    RETURNING id INTO v_conv;
    IF v_conv IS NULL THEN -- made a moment ago by the webhook or another click
      SELECT id INTO v_conv FROM public.conversations
      WHERE account_id = v_account AND contact_id = p_contact_id ORDER BY created_at LIMIT 1;
    END IF;
  END IF;

  UPDATE public.email_messages SET conversation_id = v_conv, contact_id = p_contact_id
  WHERE account_id = v_account AND conversation_id IS NULL AND party_email = v_email;

  -- the family's thread now shows the newest email if it is newer than what it showed
  UPDATE public.conversations c SET
    last_message_at = e.sent_at,
    last_message_text = e.subject,
    last_inbound_at = CASE WHEN e.direction = 'in' THEN GREATEST(c.last_inbound_at, e.sent_at) ELSE c.last_inbound_at END
  FROM (SELECT sent_at, subject, direction FROM public.email_messages
        WHERE conversation_id = v_conv ORDER BY sent_at DESC LIMIT 1) e
  WHERE c.id = v_conv AND (c.last_message_at IS NULL OR c.last_message_at < e.sent_at);
  RETURN v_conv;
END $$;
REVOKE ALL ON FUNCTION public.link_email_sender(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.link_email_sender(text, uuid) TO authenticated;
