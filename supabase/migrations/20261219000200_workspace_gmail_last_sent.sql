-- When a workspace's own Gmail last sent an email.
--
-- The settings card said "emails to your clients are sent from you@agency.com"
-- from the moment a mailbox was connected, which was a promise rather than a
-- fact: nothing had been sent from it yet, and nothing showed whether anything
-- ever was. This is the fact. It is stamped only when the email workflow
-- reports that the workspace mailbox, not the platform one, sent the message.

BEGIN;

ALTER TABLE public.workspace_gmail_connections
  ADD COLUMN last_sent_at TIMESTAMPTZ;

COMMENT ON COLUMN public.workspace_gmail_connections.last_sent_at IS
  'When the email workflow last confirmed a message was sent from this mailbox rather than the platform one. Null until that has happened.';

COMMIT;
