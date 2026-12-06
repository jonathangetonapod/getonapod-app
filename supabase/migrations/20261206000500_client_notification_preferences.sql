-- Which emails a client wants, one switch per kind.
--
-- notifications_enabled stays the master switch. These preferences narrow it:
-- a kind set to false is not sent; a kind that is absent keeps its default.
-- Milestones default on, so existing clients keep what they receive today.
-- The weekly digest defaults off and is sent only when explicitly true.
--
-- Written by portal-experience for the signed-in client and read by
-- _shared/clientNotify.ts. Both run as the service role.

ALTER TABLE public.clients
  ADD COLUMN notification_preferences JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.clients
  ADD CONSTRAINT clients_notification_preferences_object_check
  CHECK (jsonb_typeof(notification_preferences) = 'object');

COMMENT ON COLUMN public.clients.notification_preferences IS
  'Per-kind client email switches: shortlist_ready, booking_confirmed, episode_published (default on), weekly_digest (default off). notifications_enabled is the master switch.';
