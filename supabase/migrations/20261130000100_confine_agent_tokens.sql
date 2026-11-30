/*
  Confine agent (OAuth app) tokens to the MCP server.

  The Supabase Auth OAuth 2.1 server lets a person connect an AI app (a
  grok.com connector, ChatGPT, Claude) to Get On A Pod. The app receives an
  ordinary user access token with one extra claim, client_id. Without this
  migration that token would also work against the Data API and Storage
  directly, letting an approved app skip the MCP server's tool list and the
  confirmation it asks for before anything is sent or deleted.

  Edge functions refuse these tokens in _shared/workspaceAuth.ts unless the
  `mcp` function forwarded the call. This migration closes the other two doors:

  1. Data API (tables, RPC, GraphQL): a PostgREST pre-request function runs
     before every request and refuses any token carrying client_id. One check
     covers every current and future table and function, including SECURITY
     DEFINER RPCs, which row-level policies would not.
  2. Storage: a restrictive policy on storage.objects refuses the same tokens.
     Restrictive policies only narrow what the permissive ones grant, so no
     existing access for ordinary sign-ins changes.

  Ordinary sign-ins, the anon key and the service role carry no client_id and
  are unaffected. Realtime is not used by the app.
*/

CREATE OR REPLACE FUNCTION public.refuse_agent_tokens_v1()
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
  claims jsonb;
BEGIN
  BEGIN
    claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  EXCEPTION WHEN others THEN
    claims := NULL;
  END;

  IF claims ? 'client_id' AND coalesce(claims ->> 'client_id', '') <> '' THEN
    RAISE EXCEPTION 'Connected apps can only use Get On A Pod through its MCP server'
      USING ERRCODE = '42501', HINT = 'AGENT_TOKEN_NOT_ALLOWED';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.refuse_agent_tokens_v1() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.refuse_agent_tokens_v1() TO anon, authenticated, service_role;

COMMENT ON FUNCTION public.refuse_agent_tokens_v1() IS
  'PostgREST db_pre_request: refuses OAuth app (agent) tokens, which may only be used through the mcp edge function.';

ALTER ROLE authenticator SET pgrst.db_pre_request = 'public.refuse_agent_tokens_v1';
NOTIFY pgrst, 'reload config';

DROP POLICY IF EXISTS agent_tokens_refused ON storage.objects;
CREATE POLICY agent_tokens_refused
  ON storage.objects
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (coalesce((SELECT auth.jwt()) ->> 'client_id', '') = '')
  WITH CHECK (coalesce((SELECT auth.jwt()) ->> 'client_id', '') = '');
