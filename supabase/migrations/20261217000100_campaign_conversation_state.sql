-- Client campaign conversations reuse the per-thread state the retired inbox
-- kept (status + draft), keyed per host per provider campaign.
--
-- status is NOT NULL with a needs_reply default, so a row created only to
-- hold a draft would claim the team owes a reply when it may be the host who
-- does. status_explicit says whether a person actually set the status; a
-- draft-only row is written with false and its status is ignored. Existing
-- rows were set by an operator or the old pipeline, so they default to true.
--
-- status_set_at is when that decision was made: a message newer than it
-- decides again. provider_campaign_id records which provider campaign the
-- conversation belongs to, since a client's pitches can go through more than
-- one. No new policy: the table stays service-role only.

BEGIN;

ALTER TABLE public.workspace_inbox_thread_state
  ADD COLUMN IF NOT EXISTS status_explicit BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS status_set_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS provider_campaign_id TEXT;

ALTER TABLE public.workspace_inbox_thread_state
  DROP CONSTRAINT IF EXISTS workspace_inbox_thread_state_provider_campaign_id_length;
ALTER TABLE public.workspace_inbox_thread_state
  ADD CONSTRAINT workspace_inbox_thread_state_provider_campaign_id_length
    CHECK (provider_campaign_id IS NULL OR char_length(provider_campaign_id) BETWEEN 1 AND 200);

COMMIT;
