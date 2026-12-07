-- The day the host conversation behind a placement began. Entered by the
-- agency; unlike the other dates it stays on the row through every stage and
-- is never shown on the client's calendar.

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS conversation_date DATE;

COMMENT ON COLUMN public.bookings.conversation_date IS
  'Day the conversation with the host started. Agency-entered, internal. NULL means not recorded.';
