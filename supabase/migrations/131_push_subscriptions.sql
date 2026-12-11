-- 131 — Phone alerts for new WhatsApp messages (ADR 0051). One row per browser or installed app that a staff member
-- turned alerts on in. The webhook (service role) reads them to send; staff see and change only their own.

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint    text NOT NULL UNIQUE CHECK (endpoint ~ '^https://' AND length(endpoint) <= 1000),
  p256dh      text NOT NULL CHECK (length(p256dh) BETWEEN 1 AND 200),
  auth        text NOT NULL CHECK (length(auth) BETWEEN 1 AND 100),
  user_agent  text CHECK (user_agent IS NULL OR length(user_agent) <= 300),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_subscriptions_account_idx ON public.push_subscriptions (account_id);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS push_subscriptions_own_select ON public.push_subscriptions;
CREATE POLICY push_subscriptions_own_select ON public.push_subscriptions FOR SELECT TO authenticated
  USING (user_id = auth.uid());
DROP POLICY IF EXISTS push_subscriptions_own_insert ON public.push_subscriptions;
CREATE POLICY push_subscriptions_own_insert ON public.push_subscriptions FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.is_account_member(account_id));
DROP POLICY IF EXISTS push_subscriptions_own_delete ON public.push_subscriptions;
CREATE POLICY push_subscriptions_own_delete ON public.push_subscriptions FOR DELETE TO authenticated
  USING (user_id = auth.uid());

REVOKE ALL ON public.push_subscriptions FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.push_subscriptions TO authenticated;
