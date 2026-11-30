# Agent access (MCP)

People can drive their Get On A Pod workspace from an AI agent: a **grok.com
custom connector** first, and equally ChatGPT, Claude (web, desktop, Claude
Code) or any MCP client. The goal is parity with `/app`: anything a person can
do in the web app, their agent can do, with exactly their permissions.

## How it fits together

```
grok.com / ChatGPT / Claude
   │  1. POST https://getonapod.com/mcp (no token)
   │     ← 401  WWW-Authenticate: Bearer resource_metadata=".../.well-known/oauth-protected-resource/mcp"
   │  2. GET the metadata → authorization_servers: [https://<ref>.supabase.co/auth/v1]
   │  3. register (DCR), /authorize with PKCE → our /oauth/consent page → token
   │  4. POST /mcp with the person's token
   ▼
scripts/serve-production.mjs      /mcp proxy + discovery document (adds the 401 challenge)
   ▼
supabase/functions/mcp            verify_jwt = true; requireAuthenticatedUser; MCP protocol
   ▼  forwards the SAME token
existing workspace functions      account-context, workspace-clients, … (unchanged)
```

- **Auth:** the Supabase Auth OAuth 2.1 server (beta). Its access tokens are
  normal user tokens plus a `client_id` claim, so every existing function
  authorizes an agent's call exactly as it authorizes the browser. Nothing in
  `_shared/workspaceAuth.ts` changed.
- **No second implementation:** tools in `_shared/agentTools.ts` only reshape
  input and output. They never touch the database or the service-role key
  (the contract test enforces this).
- **Protocol:** `_shared/mcpProtocol.ts`, stateless, serves both protocol
  eras. Legacy clients open with `initialize` (2025-03-26 … 2025-11-25). Modern
  clients send per-request `_meta` and the `MCP-Protocol-Version`/`Mcp-Method`/
  `Mcp-Name` headers (2026-07-28).

## Turning it on in a hosted project (staging first)

Agent tokens are confined to `/mcp` (see *Agent token confinement*). Steps 1
and 2 must be done **before** the OAuth server is switched on, because the
confinement is what makes an issued token safe.

1. **Migration:** `20261130000100_confine_agent_tokens.sql` (Data API
   pre-request check and Storage policy). Apply with `db push`.
2. **Secret:** `npx supabase secrets set MCP_FORWARD_SECRET=$(openssl rand -hex 32)`,
   then redeploy `mcp` and every function that uses `_shared/workspaceAuth.ts`.
   Without the secret, agent tokens are refused everywhere and `/mcp` answers
   "not configured". It fails closed.
3. **Dashboard → Authentication → OAuth Server:** enable it, set
   *Authorization Path* to `/oauth/consent`, and enable *Dynamic client
   registration*. Grok, ChatGPT and Claude all register themselves. Supabase
   does not support Client ID Metadata Documents yet, so DCR is the path.
4. **Signing keys:** the project should use asymmetric JWT signing keys (ES256
   or RS256). The local stack already issues ES256 tokens. Check *Settings →
   JWT Keys* before enabling.
5. **Deploy order** (see shipping workflow): `npx supabase functions deploy mcp`,
   then deploy the web app (production server proxy and consent page).
6. **Function env:** `MCP_RESOURCE_URL=https://getonapod.com/mcp` (falls back
   to `APP_URL` + `/mcp`).
7. **Production server env:** already has `SUPABASE_URL`/`PUBLIC_APP_URL`.
   `SUPABASE_ANON_KEY` (or `VITE_SUPABASE_ANON_KEY`) is sent as `apikey`.
8. Run the behavior check against staging (below), then connect grok.com.

## Agent token confinement

An OAuth access token is a full Supabase user token with a `client_id` claim.
Unconfined, the app a person approves could call every edge function, table,
RPC and bucket directly, skipping the MCP tool list and its confirmation
steps. So the token works only through `/mcp`:

| Surface | How agent tokens are refused |
|---|---|
| Edge functions | `requireAuthenticatedUser` refuses a token with `client_id` unless the call was forwarded by `mcp`, proven by the `x-goap-mcp-forward` header carrying `MCP_FORWARD_SECRET` (checked in constant time, at least 32 characters). Only `mcp` passes `allowAgentToken: true`, and the contract test enforces that. The public `/mcp` proxy never forwards that header. |
| Data API (tables, RPC, GraphQL) | PostgREST pre-request `public.refuse_agent_tokens_v1()`, a single check covering every table and function, including SECURITY DEFINER RPCs |
| Storage | Restrictive policy `agent_tokens_refused` on `storage.objects` |
| Supabase Auth (account changes) | Refused by Supabase itself. The behavior script asserts 401/403 for data, password and email updates, MFA enrolment and reauthentication, then checks that email and factors are unchanged |
| Platform administrators | Refused in `requireAuthenticatedUser` even through MCP, and refused on the consent page |

Verified on a local stack by `scripts/run-mcp-oauth-behavior.mjs`. A browser
token still gets 200 everywhere, while an agent token gets 403 on functions,
tables and RPCs, and 403 with a guessed forward secret. Storage was not running
in that stack: check the policy on staging.

## Connecting Grok

grok.com → **Connectors → New connector → Custom** → server URL
`https://getonapod.com/mcp`. Grok opens the sign-in, the person approves on
`/oauth/consent`, and the tools appear. Business/Enterprise teams need an admin
to provision connectors first.

## Verifying

- `npm run test:mcp-edge-contract`: static and proxy contract (in `check:static`).
- `supabase/functions/_shared/mcpProtocol.test.ts`: protocol and tool adapters (in `check:edge`).
- `scripts/run-mcp-oauth-behavior.mjs`: the full agent path against a live stack:
  discovery → DCR → PKCE → consent → token → MCP (both eras) → refresh → revoke.
  Creates and removes a throwaway user and workspace, and refuses production URLs.

  ```bash
  SUPABASE_URL=… SUPABASE_ANON_KEY=… SUPABASE_SERVICE_ROLE_KEY=… \
  SEED_PSQL="docker exec -i supabase_db_mcp_apis psql -q -U postgres -v ON_ERROR_STOP=1" \
  MCP_URL=http://localhost:3999/mcp node scripts/run-mcp-oauth-behavior.mjs
  ```

### Phase 0 findings (local stack, 2026-11-30)

| Question | Result |
|---|---|
| Do OAuth-issued tokens pass the gateway's `verify_jwt`, `requireAuthenticatedUser`, and a downstream workspace function? | **Yes**, end to end, with no auth changes |
| Token shape | ES256, `aud: "authenticated"`, `client_id` claim, refresh token issued |
| Does refreshing work? | Yes |
| Does revoking the grant cut the agent off? | **Yes, immediately** (401 on the next call), not only at token expiry |
| Does the consent API return `redirect_uri` (shown on the consent page)? | Yes (missing from the SDK type only) |
| Authorization-server discovery | Locally only `…/auth/v1/.well-known/openid-configuration` answers. The root path-insertion URL `/.well-known/oauth-authorization-server/auth/v1` returns 404. Spec-following clients still find it (third fallback). **Check on the hosted project** that the path-insertion URL answers, as Supabase documents. |
| Local quirk | With `[auth.email] enable_signup = false` the local CLI disables email sign-in entirely, so the behavior script falls back to an admin magic link. Hosted projects are unaffected. |

## Known gaps and next phases


- **Audience:** tokens carry `aud: "authenticated"`, not the MCP resource, so
  the resource-indicator check in the MCP spec is not enforced. Any valid user
  token, including a browser session, works at `/mcp`. That stays within the
  person's own permissions. Tightening it needs a Custom Access Token Hook.
- **Phase 1:** registry of every read action across the workspace functions,
  an *AI agents* settings page (list and revoke connected apps via
  `supabase.auth.oauth.listGrants`/`revokeGrant`), audit entries per tool call,
  per-user rate limit.
- **Phase 2, parity:** write, send and destructive actions behind a
  preview → confirm token step. Long-running work (`research-run` continue
  tokens, batches) gets polling tools. A contract check fails CI when a
  workspace action has no agent tool.
- **Phase 3:** personal API keys for the xAI API, n8n and scripts (approved
  change to `_shared/workspaceAuth.ts`).
- Retire `mcp-prospect-dashboard` (local stdio server on the service-role key).
