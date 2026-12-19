-- A workspace owner's own Gmail, for the emails their clients receive.
--
-- Client-facing email leaves from the platform mailbox under the agency's
-- name. The name is theirs and the address is not, and the address is what a
-- client reads when deciding whether a message is real. A workspace that
-- connects a Gmail account sends those messages from it instead.
--
-- One connection per workspace. What is stored is the Google refresh token,
-- AES-GCM encrypted with the same key and helper as the sending-platform and
-- AI keys; it is decrypted only inside an edge function to mint a short-lived
-- access token, and never leaves Supabase.
--
-- Rows are read and written by service-role edge functions only. No tenant
-- policy is granted because nothing in the tenant app reads these tables
-- directly: the same arrangement as workspace_ai_credentials.

BEGIN;

CREATE TABLE public.workspace_gmail_connections (
  workspace_id UUID PRIMARY KEY
    REFERENCES public.workspaces(id) ON DELETE CASCADE,
  -- The address mail is sent from, as Google reported it at connect time.
  google_email TEXT NOT NULL,
  -- Google's stable account id. An address can be renamed; this cannot.
  google_subject TEXT NOT NULL,
  refresh_token_ciphertext TEXT NOT NULL,
  refresh_token_iv TEXT NOT NULL,
  -- 'connected'         client-facing email is sent from google_email
  -- 'reconnect_needed'  Google refused the token; mail goes from the platform
  --                     mailbox until the owner connects again
  status TEXT NOT NULL DEFAULT 'connected',
  -- 'token_refused'       Google would not exchange the refresh token
  -- 'gmail_unauthorized'  Gmail rejected a freshly minted access token
  -- 'gmail_refused'       Gmail refused one message (a sending limit or a
  --                       policy); the connection itself still stands
  last_error TEXT,
  last_error_at TIMESTAMPTZ,
  connected_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  connected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT workspace_gmail_connections_email_normalized
    CHECK (
      google_email = lower(btrim(google_email))
      AND char_length(google_email) BETWEEN 3 AND 254
    ),
  CONSTRAINT workspace_gmail_connections_subject_shape
    CHECK (char_length(google_subject) BETWEEN 1 AND 255),
  CONSTRAINT workspace_gmail_connections_status_vocabulary
    CHECK (status IN ('connected', 'reconnect_needed')),
  CONSTRAINT workspace_gmail_connections_error_vocabulary
    CHECK (
      last_error IS NULL
      OR last_error IN ('token_refused', 'gmail_unauthorized', 'gmail_refused')
    ),
  -- A connection that needs reconnecting always says why, and an error always
  -- carries the time it happened.
  CONSTRAINT workspace_gmail_connections_reconnect_has_reason
    CHECK (
      status = 'connected'
      OR last_error IN ('token_refused', 'gmail_unauthorized')
    ),
  CONSTRAINT workspace_gmail_connections_error_is_dated
    CHECK ((last_error IS NULL) = (last_error_at IS NULL))
);

ALTER TABLE public.workspace_gmail_connections ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.workspace_gmail_connections FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.workspace_gmail_connections FROM service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.workspace_gmail_connections TO service_role;

COMMENT ON TABLE public.workspace_gmail_connections IS
  'The Gmail account a workspace sends client-facing email from. One per workspace; the Google refresh token is AES-GCM encrypted and read by service-role edge functions only.';

CREATE TRIGGER workspace_gmail_connections_touch_updated_at
  BEFORE UPDATE ON public.workspace_gmail_connections
  FOR EACH ROW
  EXECUTE FUNCTION public.workspace_touch_updated_at();

-- ---------------------------------------------------------------------------
-- The round trip to Google's consent screen.
--
-- The state value handed to Google comes back in the browser's address bar, so
-- it is a bearer of nothing on its own: only its SHA-256 is stored, bound to
-- the person and workspace that started the connection, and it is deleted the
-- moment it is presented. Without that binding, a link carrying somebody
-- else's authorization code could attach their mailbox to this workspace.
-- ---------------------------------------------------------------------------
CREATE TABLE public.workspace_gmail_oauth_states (
  state_hash TEXT PRIMARY KEY,
  workspace_id UUID NOT NULL
    REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL
    REFERENCES auth.users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT workspace_gmail_oauth_states_hash_shape
    CHECK (state_hash ~ '^[0-9a-f]{64}$')
);

ALTER TABLE public.workspace_gmail_oauth_states ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.workspace_gmail_oauth_states FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.workspace_gmail_oauth_states FROM service_role;
GRANT SELECT, INSERT, DELETE ON TABLE public.workspace_gmail_oauth_states TO service_role;

CREATE INDEX workspace_gmail_oauth_states_workspace_idx
  ON public.workspace_gmail_oauth_states (workspace_id, user_id);

COMMENT ON TABLE public.workspace_gmail_oauth_states IS
  'Pending Connect Gmail round trips: the hash of a single-use state value, bound to the user and workspace that started it. Service-role only.';

COMMIT;
