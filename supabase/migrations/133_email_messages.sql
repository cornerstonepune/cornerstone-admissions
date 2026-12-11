-- 133 — admissions@ email in the Inbox and on the family page (ADR 0054).
-- One row per email in the admissions mailbox, read from Gmail by the cron (src/admissions/lib/email-sync.ts) or sent
-- from the portal. A row with a conversation is filed under that family's thread (the same `conversations` row as their
-- WhatsApp chat); a row without one is "Not linked" until staff link the sender to a family. Only the service role
-- writes the mail itself (sender, body, Gmail ids). Staff may change only what a person decides: tags, read, hidden.
-- Linking runs through link_email_sender() so the contact, the conversation and the account always agree.

CREATE TABLE public.email_messages (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id       uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  conversation_id  uuid REFERENCES public.conversations(id) ON DELETE SET NULL,
  contact_id       uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  gmail_id         text NOT NULL CHECK (btrim(gmail_id) <> ''),
  gmail_thread_id  text NOT NULL CHECK (btrim(gmail_thread_id) <> ''),
  rfc_message_id   text,                       -- the Message-ID header, for In-Reply-To on a reply
  direction        text NOT NULL CHECK (direction IN ('in', 'out')),
  from_email       text NOT NULL CHECK (from_email = lower(btrim(from_email)) AND from_email <> ''),
  from_name        text,
  party_email      text NOT NULL CHECK (party_email = lower(btrim(party_email)) AND party_email <> ''),  -- the parent's
                                               -- address: the sender of an email in, the first recipient of one out
  to_emails        text[] NOT NULL DEFAULT '{}',
  cc_emails        text[] NOT NULL DEFAULT '{}',
  subject          text NOT NULL DEFAULT '',
  body_text        text NOT NULL DEFAULT '',   -- the new part of the email, as text
  quoted_text      text,                       -- the earlier messages it quotes, folded away in the UI
  attachments      jsonb NOT NULL DEFAULT '[]'::jsonb,  -- [{id, filename, mime, size}]
  tags             text[] NOT NULL DEFAULT '{}',
  sent_at          timestamptz NOT NULL,
  sent_by          uuid REFERENCES auth.users(id) ON DELETE SET NULL,  -- staff who sent it from the portal
  read_at          timestamptz,
  hidden_at        timestamptz,                -- "Not a parent": off the Inbox, still in Gmail
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, gmail_id),
  CONSTRAINT email_messages_linked_together CHECK ((conversation_id IS NULL) = (contact_id IS NULL))
);
CREATE INDEX email_messages_conversation_idx ON public.email_messages (conversation_id, sent_at) WHERE conversation_id IS NOT NULL;
CREATE INDEX email_messages_unlinked_idx ON public.email_messages (account_id, party_email) WHERE conversation_id IS NULL;
CREATE INDEX email_messages_contact_idx ON public.email_messages (contact_id, sent_at DESC) WHERE contact_id IS NOT NULL;
CREATE INDEX email_messages_newest_idx ON public.email_messages (account_id, sent_at DESC);

-- A linked email sits in a conversation of its own account whose parent is its contact.
CREATE FUNCTION public.check_email_message_refs() RETURNS trigger
  LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.conversation_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.conversations c
    WHERE c.id = NEW.conversation_id AND c.account_id = NEW.account_id AND c.contact_id = NEW.contact_id
  ) THEN
    RAISE EXCEPTION 'An email can only be filed in its own account, under its parent''s conversation' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER email_messages_check_refs BEFORE INSERT OR UPDATE OF conversation_id, contact_id, account_id
  ON public.email_messages FOR EACH ROW EXECUTE FUNCTION public.check_email_message_refs();

ALTER TABLE public.email_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.email_messages FROM anon, authenticated;
GRANT SELECT ON public.email_messages TO authenticated;
GRANT UPDATE (tags, read_at, hidden_at) ON public.email_messages TO authenticated;
GRANT ALL ON public.email_messages TO service_role;

CREATE POLICY email_messages_select ON public.email_messages FOR SELECT TO authenticated
  USING (public.is_account_member(account_id));
CREATE POLICY email_messages_update ON public.email_messages FOR UPDATE TO authenticated
  USING (public.is_account_member(account_id, 'agent'))
  WITH CHECK (public.is_account_member(account_id, 'agent'));

-- Link every unlinked email with one parent address to a family: saves the address on the parent (when they have none, so
-- the next email files itself), finds or makes the parent's conversation, files the emails there. Agent and up, in the
-- caller's own account only. Returns the conversation id.
CREATE FUNCTION public.link_email_sender(p_from_email text, p_contact_id uuid) RETURNS uuid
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

  UPDATE public.contacts SET email = v_email
  WHERE id = p_contact_id AND (email IS NULL OR btrim(email) = '');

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

-- redeem_invitation refuses to delete an old account that holds data; email_messages counts too.
-- Body = migration 125's plus one line.
CREATE OR REPLACE FUNCTION public.redeem_invitation(
  p_token_hash TEXT
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_inv account_invitations%ROWTYPE;
  v_old_account_id UUID;
  v_old_account_owner UUID;
  v_has_other_members BOOLEAN;
  v_has_data BOOLEAN;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inv
  FROM account_invitations
  WHERE token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation not found' USING ERRCODE = '22023';
  END IF;
  IF v_inv.accepted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Invitation has already been redeemed'
      USING ERRCODE = '22023';
  END IF;
  IF v_inv.expires_at <= NOW() THEN
    RAISE EXCEPTION 'Invitation has expired' USING ERRCODE = '22023';
  END IF;

  SELECT p.account_id, a.owner_user_id
  INTO v_old_account_id, v_old_account_owner
  FROM profiles p
  JOIN accounts a ON a.id = p.account_id
  WHERE p.user_id = v_caller_id
  FOR UPDATE OF p, a;

  IF v_old_account_id IS NULL THEN
    INSERT INTO profiles (user_id, full_name, email, account_id, account_role)
    SELECT u.id, COALESCE(u.raw_user_meta_data->>'full_name', ''), u.email, v_inv.account_id, v_inv.role
    FROM auth.users u
    WHERE u.id = v_caller_id;

    UPDATE account_invitations
    SET accepted_at = NOW(),
        accepted_by_user_id = v_caller_id
    WHERE id = v_inv.id;

    RETURN v_inv.account_id;
  END IF;

  IF v_old_account_id = v_inv.account_id THEN
    RAISE EXCEPTION 'You are already a member of this account'
      USING ERRCODE = '23505';
  END IF;

  IF v_old_account_owner <> v_caller_id THEN
    RAISE EXCEPTION 'You are already in a shared account; sign up with a different email to join this one'
      USING ERRCODE = '23505';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE account_id = v_old_account_id
      AND user_id <> v_caller_id
  ) INTO v_has_other_members;

  IF v_has_other_members THEN
    RAISE EXCEPTION 'Your account has other members; remove them or transfer ownership before joining another account'
      USING ERRCODE = '23505';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM contacts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM conversations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM broadcasts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automation_logs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automation_pending_executions WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM flows WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM flow_runs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM pipelines WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM deals WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM message_templates WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM tags WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM custom_fields WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM contact_notes WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM whatsapp_config WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM api_keys WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM admissions_settings WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM leads WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM visits WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM lead_stage_history WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM lead_activity WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM lead_conversations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM email_messages WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM settings_changes WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM webhook_endpoints WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM quick_replies WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM notifications WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_configs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_knowledge_documents WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_knowledge_chunks WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_usage_log WHERE account_id = v_old_account_id
    LIMIT 1
  ) INTO v_has_data;

  IF v_has_data THEN
    RAISE EXCEPTION 'Your account already contains data; sign up with a different email to join this one'
      USING ERRCODE = '23505';
  END IF;

  UPDATE profiles
  SET account_id = v_inv.account_id,
      account_role = v_inv.role
  WHERE user_id = v_caller_id;

  UPDATE account_invitations
  SET accepted_at = NOW(),
      accepted_by_user_id = v_caller_id
  WHERE id = v_inv.id;

  DELETE FROM accounts WHERE id = v_old_account_id;

  RETURN v_inv.account_id;
END;
$$;
