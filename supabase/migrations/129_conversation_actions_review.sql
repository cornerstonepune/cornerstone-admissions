-- 129 — A person approves what Claude suggests from a conversation (ADR 0044).
-- The sections stay on the row as proposals: the follow-up meeting it found (follow_up), the school's action points and
-- the suggested stage. Nothing is created until a staff member approves or dismisses them; the review is stamped once.
-- ADR 0039's rule stands: staff have no UPDATE on lead_conversations. The actions route reads the row under the
-- caller's RLS and writes the stamp with the service role, only while it is still empty, before creating anything.

ALTER TABLE public.lead_conversations
  ADD COLUMN IF NOT EXISTS follow_up jsonb,            -- {date: YYYY-MM-DD, time: HH:MM or "", kind} or null
  ADD COLUMN IF NOT EXISTS actions_reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS actions_reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

-- Rows processed before today already had their call tasks made automatically: never propose them again.
UPDATE public.lead_conversations SET actions_reviewed_at = now()
  WHERE status = 'done' AND actions_reviewed_at IS NULL;

-- Stated from zero again, as 127: whatever a host grants by default on new columns, staff keep 125's rights only.
REVOKE ALL ON public.lead_conversations FROM anon, authenticated;
GRANT SELECT, DELETE ON public.lead_conversations TO authenticated;
GRANT INSERT (account_id, lead_id, kind, happened_at, created_by, audio_path, duration_s, typed_note)
  ON public.lead_conversations TO authenticated;
