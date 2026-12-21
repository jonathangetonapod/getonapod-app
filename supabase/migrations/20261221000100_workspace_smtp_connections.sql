-- A workspace owner's own mailbox, when it is not a Gmail account.
--
-- Connect Gmail covers owners whose address lives at Google. An owner whose
-- mailbox is hosted anywhere else (their web host, Zoho, Fastmail) had no way
-- to send client-facing email from it. This is that way: the owner gives the
-- outgoing mail server, the sign-in and the address, and client-facing email
-- is handed to that server over TLS.
--
-- One connection per workspace. The mailbox password is AES-GCM encrypted
-- with the same key and helper as the sending-platform keys and the Gmail
-- refresh token; it is decrypted only inside an edge function for the length
-- of one SMTP session, and never leaves Supabase.
--
-- Rows are read and written by service-role edge functions only. No tenant
-- policy is granted because nothing in the tenant app reads these tables
-- directly: the same arrangement as workspace_gmail_connections.

BEGIN;

CREATE TABLE public.workspace_smtp_connections (
  workspace_id UUID PRIMARY KEY
    REFERENCES public.workspaces(id) ON DELETE CASCADE,
  -- The outgoing mail server. Always reached with TLS from the first byte.
  host TEXT NOT NULL,
  port INTEGER NOT NULL DEFAULT 465,
  username TEXT NOT NULL,
  -- The address mail is sent from.
  from_email TEXT NOT NULL,
  password_ciphertext TEXT NOT NULL,
  password_iv TEXT NOT NULL,
  -- 'connected'         client-facing email is sent from from_email
  -- 'reconnect_needed'  the server refused the sign-in; mail goes from the
  --                     platform mailbox until the owner connects again
  status TEXT NOT NULL DEFAULT 'connected',
  -- 'auth_refused'      the server would not accept the username and password
  -- 'smtp_refused'      the server refused one message (a sending limit or a
  --                     policy); the connection itself still stands
  -- 'smtp_unreachable'  the server could not be reached for one message
  last_error TEXT,
  last_error_at TIMESTAMPTZ,
  -- When this mailbox last sent an email. Null until it has.
  last_sent_at TIMESTAMPTZ,
  connected_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  connected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT workspace_smtp_connections_host_shape
    CHECK (
      host = lower(btrim(host))
      AND char_length(host) BETWEEN 4 AND 253
      AND host ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'
    ),
  -- Implicit TLS only: the one port on which nothing is ever said in the clear.
  CONSTRAINT workspace_smtp_connections_port_allowed
    CHECK (port = 465),
  CONSTRAINT workspace_smtp_connections_username_shape
    CHECK (char_length(username) BETWEEN 1 AND 320),
  CONSTRAINT workspace_smtp_connections_from_normalized
    CHECK (
      from_email = lower(btrim(from_email))
      AND char_length(from_email) BETWEEN 3 AND 254
    ),
  CONSTRAINT workspace_smtp_connections_status_vocabulary
    CHECK (status IN ('connected', 'reconnect_needed')),
  CONSTRAINT workspace_smtp_connections_error_vocabulary
    CHECK (
      last_error IS NULL
      OR last_error IN ('auth_refused', 'smtp_refused', 'smtp_unreachable')
    ),
  -- A connection that needs reconnecting always says why, and an error always
  -- carries the time it happened. COALESCE because a CHECK passes on NULL:
  -- without it a missing reason would satisfy the rule it exists to enforce.
  CONSTRAINT workspace_smtp_connections_reconnect_has_reason
    CHECK (status = 'connected' OR COALESCE(last_error = 'auth_refused', false)),
  CONSTRAINT workspace_smtp_connections_error_is_dated
    CHECK ((last_error IS NULL) = (last_error_at IS NULL))
);

ALTER TABLE public.workspace_smtp_connections ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.workspace_smtp_connections FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.workspace_smtp_connections FROM service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.workspace_smtp_connections TO service_role;

COMMENT ON TABLE public.workspace_smtp_connections IS
  'The non-Gmail mailbox a workspace sends client-facing email from. One per workspace; the mailbox password is AES-GCM encrypted and read by service-role edge functions only.';

CREATE TRIGGER workspace_smtp_connections_touch_updated_at
  BEFORE UPDATE ON public.workspace_smtp_connections
  FOR EACH ROW
  EXECUTE FUNCTION public.workspace_touch_updated_at();

-- ---------------------------------------------------------------------------
-- One row per email this path has taken charge of.
--
-- The email workflow remembers which operations it has already sent, so a
-- replayed request never produces a second copy. A message handed to a
-- workspace's own mail server never reaches that memory, so the same promise
-- is kept here: the row is claimed before the server is spoken to, and a
-- replay reads what became of the first attempt instead of sending again.
--
-- Only the SHA-256 of the operation key is kept. Nothing about the message,
-- its recipient or its content is stored.
-- ---------------------------------------------------------------------------
CREATE TABLE public.workspace_smtp_deliveries (
  workspace_id UUID NOT NULL
    REFERENCES public.workspaces(id) ON DELETE CASCADE,
  operation_key_hash TEXT NOT NULL,
  -- 'sending'   claimed; the outcome is not known yet (or never became known)
  -- 'sent'      the workspace's mail server accepted the message
  -- 'platform'  this path stood down and the platform mailbox was asked
  status TEXT NOT NULL DEFAULT 'sending',
  provider_message_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  PRIMARY KEY (workspace_id, operation_key_hash),
  CONSTRAINT workspace_smtp_deliveries_hash_shape
    CHECK (operation_key_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT workspace_smtp_deliveries_status_vocabulary
    CHECK (status IN ('sending', 'sent', 'platform')),
  CONSTRAINT workspace_smtp_deliveries_message_id_shape
    CHECK (provider_message_id IS NULL OR char_length(provider_message_id) BETWEEN 1 AND 255)
);

ALTER TABLE public.workspace_smtp_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.workspace_smtp_deliveries FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.workspace_smtp_deliveries FROM service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.workspace_smtp_deliveries TO service_role;

COMMENT ON TABLE public.workspace_smtp_deliveries IS
  'Emails a workspace''s own mail server was asked to send, keyed by the hash of the operation key, so a replay never sends twice. Service-role only.';

CREATE TRIGGER workspace_smtp_deliveries_touch_updated_at
  BEFORE UPDATE ON public.workspace_smtp_deliveries
  FOR EACH ROW
  EXECUTE FUNCTION public.workspace_touch_updated_at();

COMMIT;
