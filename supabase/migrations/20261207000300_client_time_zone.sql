-- The time zone a client prefers to schedule in, set by their agency on the
-- Guest brief tab (workspace-clients, action time-zone-set).

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS time_zone TEXT;

COMMENT ON COLUMN public.clients.time_zone IS
  'IANA name of the client''s preferred scheduling time zone, e.g. America/New_York. NULL means not set.';
