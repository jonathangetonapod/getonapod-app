import {
  decryptGmailRefreshToken,
  encryptGmailRefreshToken,
  exchangeGmailAuthorizationCode,
  gmailAuthorizationUrl,
  GMAIL_SENDER_EVENTS,
  googleIdentityFromIdToken,
  mintGmailAccessToken,
  releaseGmailGrant,
  retireGmailConnectionIfOrphaned,
  sendGmailTestEmail,
  sendWorkspaceEmail,
} from './gmailConnection.ts'
import { HttpError } from './httpError.ts'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

const SETTINGS = { clientId: 'client-id.apps.googleusercontent.com', clientSecret: 'client-secret' }
const WORKSPACE = '11111111-1111-4111-8111-111111111111'
const ACCESS_TOKEN = 'ya29.access-token-for-one-send-only'
const WEBHOOK = 'https://n8n.example.test/webhook/goap-email'

function configure(): void {
  Deno.env.set('GOOGLE_OAUTH_CLIENT_ID', SETTINGS.clientId)
  Deno.env.set('GOOGLE_OAUTH_CLIENT_SECRET', SETTINGS.clientSecret)
  Deno.env.set('INSTANTLY_CREDENTIAL_ENCRYPTION_KEY', 'test-encryption-secret-of-at-least-32-chars')
  Deno.env.set('N8N_EMAIL_WEBHOOK_URL', WEBHOOK)
  Deno.env.set('N8N_EMAIL_WEBHOOK_SECRET', 'shared-secret')
  Deno.env.set('APP_URL', 'https://getonapod.com')
}

function idToken(claims: Record<string, unknown>): string {
  const segment = (value: unknown) => btoa(JSON.stringify(value)).replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/u, '')
  return `${segment({ alg: 'RS256' })}.${segment(claims)}.signature`
}

const GOOD_CLAIMS = {
  iss: 'https://accounts.google.com',
  aud: SETTINGS.clientId,
  sub: 'google-subject-1',
  email: 'Owner@Agency.com',
  email_verified: true,
}

interface Call { url: string; headers: Record<string, string>; body: string }

/** Answers each request by URL and keeps what was asked. */
function stubFetch(routes: Record<string, () => Response | Promise<Response>>): { calls: Call[]; restore: () => void } {
  const original = globalThis.fetch
  const calls: Call[] = []
  globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string>, body: String(init?.body ?? '') })
    const route = routes[url]
    if (!route) return Promise.reject(new TypeError(`unexpected request to ${url}`))
    return Promise.resolve(route())
  }) as typeof fetch
  return { calls, restore: () => { globalThis.fetch = original } }
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })

interface Operation { table: string; kind: 'select' | 'update' | 'delete'; values?: Record<string, unknown>; filters: Array<[string, string, unknown]> }

/** The slice of the Supabase client this module uses, recording every call. */
const OWNER = [{ role: 'owner', status: 'active', workspaces: { is_default: false } }]

function fakeAdmin(rows: {
  connection?: Record<string, unknown> | null
  others?: unknown[]
  /** The connector's active memberships in the workspace. They own it unless a test says otherwise. */
  memberships?: unknown[] | null
}) {
  const operations: Operation[] = []
  const admin = {
    from(table: string) {
      const operation: Operation = { table, kind: 'select', filters: [] }
      operations.push(operation)
      const builder = {
        select: () => builder,
        update: (values: Record<string, unknown>) => { operation.kind = 'update'; operation.values = values; return builder },
        delete: () => { operation.kind = 'delete'; return builder },
        eq: (column: string, value: unknown) => { operation.filters.push([column, 'eq', value]); return builder },
        neq: (column: string, value: unknown) => { operation.filters.push([column, 'neq', value]); return builder },
        limit: () => builder,
        maybeSingle: () => Promise.resolve({
          data: table === 'workspaces' ? { name: 'Agency' } : rows.connection ?? null,
          error: null,
        }),
        then: (resolve: (value: { data: unknown; error: unknown }) => unknown) =>
          Promise.resolve(table === 'workspace_memberships'
            ? rows.memberships === null ? { data: null, error: { message: 'unreachable' } } : { data: rows.memberships ?? OWNER, error: null }
            // A write that takes a working connection out of service answers
            // with the row it changed, as the database does.
            : operation.kind === 'update' && operation.values?.status === 'reconnect_needed'
              ? { data: rows.connection?.status === 'connected' ? [rows.connection] : [], error: null }
              : { data: operation.kind === 'select' ? rows.others ?? [] : null, error: null }).then(resolve),
      }
      return builder
    },
  }
  return { admin, operations }
}

async function connectionRow(overrides: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  const encrypted = await encryptGmailRefreshToken('1//refresh-token')
  return {
    workspace_id: WORKSPACE,
    google_email: 'owner@agency.com',
    google_subject: 'google-subject-1',
    refresh_token_ciphertext: encrypted.ciphertext,
    refresh_token_iv: encrypted.iv,
    status: 'connected',
    last_error: null,
    connected_by: '22222222-2222-4222-8222-222222222222',
    ...overrides,
  }
}

const invitation = {
  event: 'onboarding.invitation' as const,
  to: ['client@example.com'],
  senderName: 'Agency',
  replyTo: 'hello@agency.com',
  idempotencyKey: 'onboarding:op-1',
  data: { url: 'https://getonapod.com/onboarding/x' },
}

Deno.test('only the seven client-facing events change sender', () => {
  assert(GMAIL_SENDER_EVENTS.size === 7, 'seven events')
  for (const event of ['workspace.client_approved', 'portal.addon_request', 'billing.checkout_link', 'billing.auto_refill_paused', 'clips.lead_alert', 'clips.lead_confirmation'] as const) {
    assert(!GMAIL_SENDER_EVENTS.has(event), `${event} is addressed to the agency or the platform`)
  }
})

Deno.test('the consent URL asks for send-only access and a lasting grant', () => {
  configure()
  const url = new URL(gmailAuthorizationUrl(SETTINGS, 'state-value'))
  assert(url.origin + url.pathname === 'https://accounts.google.com/o/oauth2/v2/auth', 'Google authorize endpoint')
  assert(url.searchParams.get('scope') === 'openid email https://www.googleapis.com/auth/gmail.send', 'send only, plus identity')
  assert(url.searchParams.get('access_type') === 'offline' && url.searchParams.get('prompt') === 'consent', 'a refresh token every time')
  assert(url.searchParams.get('redirect_uri') === 'https://getonapod.com/app/settings/gmail/callback', 'the registered platform callback')
  assert(url.searchParams.get('state') === 'state-value', 'state round-trips')
})

Deno.test('an ID token is believed only for this app, from Google, with a verified address', () => {
  const identity = googleIdentityFromIdToken(idToken(GOOD_CLAIMS), SETTINGS.clientId)
  assert(identity?.email === 'owner@agency.com' && identity.subject === 'google-subject-1', 'the address is normalized')
  assert(googleIdentityFromIdToken(idToken({ ...GOOD_CLAIMS, aud: 'another-app' }), SETTINGS.clientId) === null, 'another audience')
  assert(googleIdentityFromIdToken(idToken({ ...GOOD_CLAIMS, iss: 'https://evil.example' }), SETTINGS.clientId) === null, 'another issuer')
  assert(googleIdentityFromIdToken(idToken({ ...GOOD_CLAIMS, email_verified: false }), SETTINGS.clientId) === null, 'an unverified address')
  assert(googleIdentityFromIdToken('not-a-token', SETTINGS.clientId) === null, 'a malformed token')
})

Deno.test('the stored refresh token round-trips and is not kept in the clear', async () => {
  configure()
  const encrypted = await encryptGmailRefreshToken('1//refresh-token')
  assert(!encrypted.ciphertext.includes('refresh-token'), 'ciphertext is not the token')
  assert(await decryptGmailRefreshToken(encrypted) === '1//refresh-token', 'decrypts to the token')
})

Deno.test('only invalid_grant means the owner must reconnect', async () => {
  const token = 'https://oauth2.googleapis.com/token'
  let stub = stubFetch({ [token]: () => json(200, { access_token: ACCESS_TOKEN }) })
  try {
    const minted = await mintGmailAccessToken(SETTINGS, '1//refresh-token')
    assert(minted.ok && minted.accessToken === ACCESS_TOKEN, 'a 200 mints')
    assert(stub.calls[0].body.includes('grant_type=refresh_token'), 'a refresh grant')
  } finally { stub.restore() }

  stub = stubFetch({ [token]: () => json(400, { error: 'invalid_grant' }) })
  try {
    const refused = await mintGmailAccessToken(SETTINGS, '1//refresh-token')
    assert(refused.ok === false && refused.reason === 'refused', 'invalid_grant is final')
  } finally { stub.restore() }

  // Our own client secret being wrong is not the workspace's problem.
  stub = stubFetch({ [token]: () => json(401, { error: 'invalid_client' }) })
  try {
    const misconfigured = await mintGmailAccessToken(SETTINGS, '1//refresh-token')
    assert(misconfigured.ok === false && misconfigured.reason === 'unavailable', 'invalid_client is ours')
  } finally { stub.restore() }

  stub = stubFetch({})
  try {
    const down = await mintGmailAccessToken(SETTINGS, '1//refresh-token')
    assert(down.ok === false && down.reason === 'unavailable', 'a network failure is not a refusal')
  } finally { stub.restore() }
})

Deno.test('an email for the agency itself never touches the connection', async () => {
  configure()
  const stub = stubFetch({ [WEBHOOK]: () => json(200, { status: 'sent', provider_message_id: 'gm_1' }) })
  const { admin, operations } = fakeAdmin({ connection: await connectionRow() })
  try {
    const result = await sendWorkspaceEmail(admin, WORKSPACE, { event: 'workspace.client_approved', to: ['owner@agency.com'], data: {} })
    assert(result.status === 'sent' && result.sentVia === undefined, 'sent as before')
    assert(operations.length === 0, 'no connection lookup')
    assert(stub.calls.length === 1 && !('x-gmail-access-token' in stub.calls[0].headers), 'no token offered')
  } finally { stub.restore() }
})

Deno.test('a connected workspace offers its mailbox in headers and never in the body', async () => {
  configure()
  const stub = stubFetch({
    'https://oauth2.googleapis.com/token': () => json(200, { access_token: ACCESS_TOKEN }),
    [WEBHOOK]: () => json(200, { status: 'sent', provider_message_id: 'gm_1', sent_via: 'workspace_gmail' }),
  })
  const { admin, operations } = fakeAdmin({ connection: await connectionRow() })
  try {
    const result = await sendWorkspaceEmail(admin, WORKSPACE, invitation)
    assert(result.status === 'sent' && result.sentVia === 'workspace_gmail', 'sent from the workspace mailbox')
    const send = stub.calls[1]
    assert(send.headers['x-gmail-access-token'] === ACCESS_TOKEN, 'the token rides in a header')
    assert(send.headers['x-gmail-send-as'] === 'owner@agency.com', 'with the address it belongs to')
    assert(!send.body.includes(ACCESS_TOKEN) && !send.body.includes('owner@agency.com'), 'the body is what it always was')
    assert(JSON.parse(send.body).reply_to === 'hello@agency.com', 'the reply-to the agency chose is kept')
    const stamp = operations.filter((operation) => operation.kind === 'update')
    assert(stamp.length === 1 && typeof stamp[0].values?.last_sent_at === 'string', 'the send is stamped as proof')
    assert(!('last_error' in (stamp[0].values ?? {})) && !('status' in (stamp[0].values ?? {})), 'and nothing else changes')
  } finally { stub.restore() }
})

Deno.test('a refused refresh token asks for a reconnect and the platform mailbox sends', async () => {
  configure()
  const stub = stubFetch({
    'https://oauth2.googleapis.com/token': () => json(400, { error: 'invalid_grant' }),
    [WEBHOOK]: () => json(200, { status: 'sent', provider_message_id: 'gm_1' }),
  })
  const { admin, operations } = fakeAdmin({ connection: await connectionRow() })
  try {
    const result = await sendWorkspaceEmail(admin, WORKSPACE, invitation)
    assert(result.status === 'sent', 'the email still goes out')
    assert(!('x-gmail-access-token' in stub.calls[1].headers), 'from the platform mailbox')
    const update = operations.find((operation) => operation.kind === 'update')
    assert(update?.values?.status === 'reconnect_needed' && update.values.last_error === 'token_refused', 'reconnect is recorded')
    assert(update !== undefined, 'an update was made')
    assert(JSON.stringify(update.filters) === JSON.stringify([
      ['workspace_id', 'eq', WORKSPACE], ['google_subject', 'eq', 'google-subject-1'], ['status', 'eq', 'connected'],
    ]), 'for this account only, and only while it was working')
  } finally { stub.restore() }
})

Deno.test('a workspace waiting on a reconnect is not asked for a token again', async () => {
  configure()
  const stub = stubFetch({ [WEBHOOK]: () => json(200, { status: 'sent', provider_message_id: 'gm_1' }) })
  const { admin } = fakeAdmin({ connection: await connectionRow({ status: 'reconnect_needed', last_error: 'token_refused' }) })
  try {
    const result = await sendWorkspaceEmail(admin, WORKSPACE, invitation)
    assert(result.status === 'sent' && stub.calls.length === 1, 'one request, to the workflow')
  } finally { stub.restore() }
})

Deno.test('a slow or unreachable Google never fails the email', async () => {
  configure()
  const stub = stubFetch({ [WEBHOOK]: () => json(200, { status: 'sent', provider_message_id: 'gm_1' }) })
  const { admin, operations } = fakeAdmin({ connection: await connectionRow() })
  try {
    const result = await sendWorkspaceEmail(admin, WORKSPACE, invitation)
    assert(result.status === 'sent', 'sent from the platform mailbox')
    assert(operations.every((operation) => operation.kind === 'select'), 'and the connection is left as it was')
  } finally { stub.restore() }
})

Deno.test('what Gmail refused decides what the owner is told', async () => {
  configure()
  const outcome = async (gmailError: number) => {
    const stub = stubFetch({
      'https://oauth2.googleapis.com/token': () => json(200, { access_token: ACCESS_TOKEN }),
      [WEBHOOK]: () => json(200, { status: 'sent', provider_message_id: 'gm_1', sent_via: 'platform', gmail_error: gmailError }),
    })
    const { admin, operations } = fakeAdmin({ connection: await connectionRow() })
    try {
      const result = await sendWorkspaceEmail(admin, WORKSPACE, invitation)
      assert(result.status === 'sent' && result.sentVia === 'platform' && result.gmailError === gmailError, 'the fallback is reported as sent')
      return operations.find((operation) => operation.kind === 'update')?.values
    } finally { stub.restore() }
  }
  const unauthorized = await outcome(401)
  assert(unauthorized?.status === 'reconnect_needed' && unauthorized.last_error === 'gmail_unauthorized', 'a 401 ends the connection')
  const limited = await outcome(429)
  assert(limited?.status === undefined && limited?.last_error === 'gmail_refused', 'a limit leaves it connected, with a note')
})

Deno.test('a clean send clears an earlier refusal', async () => {
  configure()
  const stub = stubFetch({
    'https://oauth2.googleapis.com/token': () => json(200, { access_token: ACCESS_TOKEN }),
    [WEBHOOK]: () => json(200, { status: 'sent', provider_message_id: 'gm_1', sent_via: 'workspace_gmail' }),
  })
  const { admin, operations } = fakeAdmin({ connection: await connectionRow({ last_error: 'gmail_refused' }) })
  try {
    await sendWorkspaceEmail(admin, WORKSPACE, invitation)
    const update = operations.find((operation) => operation.kind === 'update')
    assert(update?.values?.last_error === null && update.values.last_error_at === null, 'the note is cleared')
  } finally { stub.restore() }
})

Deno.test('a grant without permission to send is refused and handed back', async () => {
  configure()
  const stub = stubFetch({
    'https://oauth2.googleapis.com/token': () => json(200, {
      access_token: ACCESS_TOKEN,
      refresh_token: '1//refresh-token',
      scope: 'openid https://www.googleapis.com/auth/userinfo.email',
      id_token: idToken(GOOD_CLAIMS),
    }),
    'https://oauth2.googleapis.com/revoke': () => json(200, {}),
  })
  try {
    let caught: unknown
    try { await exchangeGmailAuthorizationCode(SETTINGS, 'auth-code') } catch (error) { caught = error }
    assert(caught instanceof HttpError && caught.code === 'GMAIL_SEND_NOT_GRANTED', 'refused by name')
    assert(stub.calls[1]?.url === 'https://oauth2.googleapis.com/revoke' && stub.calls[1].body.includes('token='), 'and revoked')
  } finally { stub.restore() }
})

Deno.test('a full grant yields the address, the account id and the refresh token', async () => {
  configure()
  const stub = stubFetch({
    'https://oauth2.googleapis.com/token': () => json(200, {
      access_token: ACCESS_TOKEN,
      refresh_token: '1//refresh-token',
      scope: 'openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/gmail.send',
      id_token: idToken(GOOD_CLAIMS),
    }),
  })
  try {
    const grant = await exchangeGmailAuthorizationCode(SETTINGS, 'auth-code')
    assert(grant.email === 'owner@agency.com' && grant.subject === 'google-subject-1' && grant.refreshToken === '1//refresh-token', 'the grant')
    assert(stub.calls[0].body.includes('redirect_uri=https%3A%2F%2Fgetonapod.com%2Fapp%2Fsettings%2Fgmail%2Fcallback'), 'the same callback as the consent URL')
  } finally { stub.restore() }
})

Deno.test('a Google account another workspace sends from is not revoked', async () => {
  configure()
  const stub = stubFetch({ 'https://oauth2.googleapis.com/revoke': () => json(200, {}) })
  try {
    const row = await connectionRow() as Parameters<typeof releaseGmailGrant>[1]
    const shared = fakeAdmin({ others: [{ workspace_id: 'another' }] })
    assert(await releaseGmailGrant(shared.admin, row) === 'shared', 'left standing for the other workspace')
    const before: number = stub.calls.length
    assert(before === 0, 'and Google is not called')
    const alone = fakeAdmin({ others: [] })
    assert(await releaseGmailGrant(alone.admin, row) === 'revoked', 'revoked when nobody else uses it')
    const after: number = stub.calls.length
    assert(after === 1, 'with one call to Google')
  } finally { stub.restore() }
})

Deno.test('a mailbox is not used once the person who connected it no longer owns the workspace', async () => {
  configure()
  const stub = stubFetch({
    'https://oauth2.googleapis.com/revoke': () => json(200, {}),
    [WEBHOOK]: () => json(200, { status: 'sent', provider_message_id: 'gm_1' }),
  })
  // Ownership was transferred: the connector is an admin of a tenant workspace now.
  const { admin, operations } = fakeAdmin({
    connection: await connectionRow(),
    memberships: [{ role: 'admin', status: 'active', workspaces: { is_default: false } }],
  })
  try {
    const result = await sendWorkspaceEmail(admin, WORKSPACE, invitation)
    assert(result.status === 'sent', 'the email still goes out')
    const send = stub.calls.find((call) => call.url === WEBHOOK)
    assert(send !== undefined && !('x-gmail-access-token' in send.headers), 'from the platform mailbox')
    assert(stub.calls.every((call) => call.url !== 'https://oauth2.googleapis.com/token'), 'no token is minted')
    assert(stub.calls.some((call) => call.url === 'https://oauth2.googleapis.com/revoke'), 'the grant is handed back')
    const removed = operations.find((operation) => operation.kind === 'delete')
    assert(removed?.table === 'workspace_gmail_connections', 'and the connection is forgotten')
  } finally { stub.restore() }
})

Deno.test('who may stand behind a connection', async () => {
  configure()
  const stub = stubFetch({ 'https://oauth2.googleapis.com/revoke': () => json(200, {}) })
  try {
    const row = { ...(await connectionRow()), workspace_id: WORKSPACE } as Parameters<typeof retireGmailConnectionIfOrphaned>[1]
    const verdict = async (memberships: unknown[] | null, connection = row) =>
      await retireGmailConnectionIfOrphaned(fakeAdmin({ memberships }).admin, connection)
    assert(await verdict(OWNER) === 'kept', 'the owner')
    assert(await verdict([{ role: 'admin', status: 'active', workspaces: { is_default: true } }]) === 'kept', 'an administrator of the platform workspace')
    assert(await verdict([{ role: 'member', status: 'active', workspaces: { is_default: true } }]) === 'retired', 'not a member')
    assert(await verdict([]) === 'retired', 'not somebody removed or suspended')
    assert(await verdict(OWNER, { ...row, connected_by: null }) === 'retired', 'not a deleted account')
    // A failed read is not a verdict: nothing is revoked and nothing deleted.
    const before: number = stub.calls.length
    const unreachable = fakeAdmin({ memberships: null })
    assert(await retireGmailConnectionIfOrphaned(unreachable.admin, row) === 'unknown', 'unknown when it cannot be read')
    const after: number = stub.calls.length
    assert(after === before && unreachable.operations.every((operation) => operation.kind === 'select'), 'and the connection is left alone')
  } finally { stub.restore() }
})

Deno.test('a membership that cannot be read sends from the platform mailbox and keeps the connection', async () => {
  configure()
  const stub = stubFetch({ [WEBHOOK]: () => json(200, { status: 'sent', provider_message_id: 'gm_1' }) })
  const { admin, operations } = fakeAdmin({ connection: await connectionRow(), memberships: null })
  try {
    const result = await sendWorkspaceEmail(admin, WORKSPACE, invitation)
    assert(result.status === 'sent' && stub.calls.length === 1, 'one request, to the workflow')
    assert(operations.every((operation) => operation.kind === 'select'), 'nothing is written')
  } finally { stub.restore() }
})

Deno.test('the owner is told once when their mailbox stops being used', async () => {
  configure()
  const stub = stubFetch({
    'https://oauth2.googleapis.com/token': () => json(400, { error: 'invalid_grant' }),
    [WEBHOOK]: () => json(200, { status: 'sent', provider_message_id: 'gm_1' }),
  })
  const { admin } = fakeAdmin({
    connection: await connectionRow(),
    memberships: [{ role: 'owner', status: 'active', email_normalized: 'owner@agency.com', workspaces: { is_default: false } }],
  })
  try {
    const result = await sendWorkspaceEmail(admin, WORKSPACE, invitation)
    assert(result.status === 'sent', 'the client email still goes out')
    const posts = stub.calls.filter((call) => call.url === WEBHOOK).map((call) => JSON.parse(call.body))
    const notice = posts.find((post) => post.event === 'workspace.gmail_reconnect_needed')
    assert(notice !== undefined, 'the owner is emailed')
    assert(JSON.stringify(notice.to) === '["owner@agency.com"]', 'at their sign-in address')
    assert(notice.data.settings_url === 'https://getonapod.com/app/settings?section=integrations', 'with the way back')
    assert(/^gmail-reconnect:.*:\d{4}-\d{2}-\d{2}$/u.test(notice.idempotency_key), 'at most once a day')
    assert(posts.some((post) => post.event === 'onboarding.invitation'), 'alongside the email that found it')
    assert(stub.calls.every((call) => !('x-gmail-access-token' in call.headers)), 'both from the platform mailbox')
  } finally { stub.restore() }
})

Deno.test('a test email goes from the connected mailbox to itself and nowhere else', async () => {
  configure()
  const stub = stubFetch({
    'https://oauth2.googleapis.com/token': () => json(200, { access_token: ACCESS_TOKEN }),
    [WEBHOOK]: () => json(200, { status: 'sent', provider_message_id: 'gm_1', sent_via: 'workspace_gmail' }),
  })
  const { admin, operations } = fakeAdmin({ connection: await connectionRow() })
  try {
    const result = await sendGmailTestEmail(admin, WORKSPACE)
    assert(result.status === 'sent' && result.sentVia === 'workspace_gmail', 'reported as sent from the mailbox')
    const send = stub.calls[1]
    const body = JSON.parse(send.body)
    assert(body.event === 'workspace.gmail_test' && JSON.stringify(body.to) === '["owner@agency.com"]', 'addressed to the connected address only')
    assert(send.headers['x-gmail-send-as'] === 'owner@agency.com', 'and sent as it')
    assert(operations.some((operation) => typeof operation.values?.last_sent_at === 'string'), 'which counts as proof')
  } finally { stub.restore() }
})

Deno.test('a test says so when the platform mailbox sent it, or when nothing is connected', async () => {
  configure()
  let stub = stubFetch({
    'https://oauth2.googleapis.com/token': () => json(200, { access_token: ACCESS_TOKEN }),
    [WEBHOOK]: () => json(200, { status: 'sent', provider_message_id: 'gm_1' }),
  })
  try {
    const ignored = await sendGmailTestEmail(fakeAdmin({ connection: await connectionRow() }).admin, WORKSPACE)
    assert(ignored.status === 'sent' && ignored.sentVia === 'platform', 'a workflow that ignored the mailbox is not a success')
  } finally { stub.restore() }

  stub = stubFetch({})
  try {
    const none = await sendGmailTestEmail(fakeAdmin({ connection: null }).admin, WORKSPACE)
    assert(none.status === 'not_connected' && none.sentVia === null && stub.calls.length === 0, 'nothing is sent without a mailbox')
  } finally { stub.restore() }
})
