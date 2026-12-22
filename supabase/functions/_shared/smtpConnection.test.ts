import { sendWorkspaceEmail } from './gmailConnection.ts'
import { HttpError } from './httpError.ts'
import type { SmtpConnection } from './smtpClient.ts'
import {
  checkSmtpMailbox,
  encryptSmtpPassword,
  normalizeSmtpHost,
  normalizeSmtpSettings,
  resolveWorkspaceSmtpSender,
  sendSmtpTestEmail,
  sendWorkspaceSmtpEmail,
  smtpHostReach,
} from './smtpConnection.ts'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

const WORKSPACE = '11111111-1111-4111-8111-111111111111'
const OWNER_ID = '22222222-2222-4222-8222-222222222222'
const WEBHOOK = 'https://n8n.example.test/webhook/goap-email'
const PASSWORD = 'mailbox-password-never-leaves'
const CONNECTED_AT = '2026-12-21T10:00:00.000000+00:00'
const encoder = new TextEncoder()
const decoder = new TextDecoder()

function configure(): void {
  Deno.env.delete('GOOGLE_OAUTH_CLIENT_ID')
  Deno.env.delete('GOOGLE_OAUTH_CLIENT_SECRET')
  Deno.env.set('INSTANTLY_CREDENTIAL_ENCRYPTION_KEY', 'test-encryption-secret-of-at-least-32-chars')
  Deno.env.set('N8N_EMAIL_WEBHOOK_URL', WEBHOOK)
  Deno.env.set('N8N_EMAIL_WEBHOOK_SECRET', 'shared-secret')
  Deno.env.set('APP_URL', 'https://getonapod.com')
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })

interface Call { url: string; headers: Record<string, string>; body: string }

/**
 * The resolver says where the mail server is ('fail' makes it unable to
 * answer); the webhook answers by script.
 */
function stubFetch(webhook: Array<() => Response>, address = '35.214.10.10', ipv6: string | null = null) {
  const original = globalThis.fetch
  const calls: Call[] = []
  const fetcher = ((input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    if (url.startsWith('https://cloudflare-dns.com/dns-query')) {
      if (address === 'fail') return Promise.resolve(json(200, { Status: 2 }))
      const type = url.endsWith('type=A') ? 1 : 28
      const data = type === 1 ? address : ipv6
      return Promise.resolve(json(200, { Status: 0, Answer: data ? [{ type, data }] : [] }))
    }
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string>, body: String(init?.body ?? '') })
    const next = webhook.shift()
    if (url !== WEBHOOK || !next) return Promise.reject(new TypeError(`unexpected request to ${url}`))
    return Promise.resolve(next())
  }) as typeof fetch
  globalThis.fetch = fetcher
  return { calls, fetcher, restore: () => { globalThis.fetch = original } }
}

/** A mail server that signs anyone in and answers the message body by script. */
function mailServer(script: { auth?: string; body?: string | null } = {}) {
  const sessions: string[][] = []
  const dialled: Array<{ host: string; port: number; address: string | null | undefined }> = []
  const dial = (host: string, port: number, address?: string | null) => {
    dialled.push({ host, port, address })
    const received: string[] = []
    sessions.push(received)
    const outbox: Array<string | null> = ['220 ready\r\n']
    let inBody = false
    let buffered = ''
    const connection: SmtpConnection = {
      read(buffer) {
        const next = outbox.shift()
        if (next === undefined || next === null) return Promise.resolve(null)
        const bytes = encoder.encode(next)
        buffer.set(bytes)
        return Promise.resolve(bytes.length)
      },
      write(data) {
        buffered += decoder.decode(data)
        for (;;) {
          const end = buffered.indexOf(inBody ? '\r\n.\r\n' : '\r\n')
          if (end < 0) break
          const line = buffered.slice(0, end)
          buffered = buffered.slice(end + (inBody ? 5 : 2))
          if (inBody) {
            inBody = false
            received.push(`BODY:${line}`)
            outbox.push(script.body === undefined ? '250 queued\r\n' : script.body)
          } else {
            received.push(line)
            if (line === 'QUIT') continue
            if (line.startsWith('EHLO')) outbox.push('250-hi\r\n250 AUTH PLAIN\r\n')
            else if (line.startsWith('AUTH')) outbox.push(script.auth ?? '235 ok\r\n')
            else if (line === 'DATA') { inBody = true; outbox.push('354 go\r\n') }
            else outbox.push('250 ok\r\n')
          }
        }
        return Promise.resolve(data.length)
      },
      close() {},
    }
    return Promise.resolve(connection)
  }
  return { dial, sessions, dialled }
}

type Row = Record<string, unknown>
interface State {
  connection: Row | null
  deliveries: Map<string, Row>
  memberships: unknown[] | null
  failClaim?: boolean
}

/** The slice of the Supabase client this module uses, with real enough state. */
function fakeAdmin(state: State) {
  const admin = {
    from(table: string) {
      let kind: 'select' | 'insert' | 'update' | 'delete' = 'select'
      let values: Row = {}
      const filters: Record<string, unknown> = {}
      const settle = (): { data: unknown; error: unknown } => {
        if (table === 'workspace_memberships') {
          return state.memberships === null
            ? { data: null, error: { message: 'unreachable' } }
            : { data: state.memberships, error: null }
        }
        if (table === 'workspaces') return { data: { name: 'Agency' }, error: null }
        if (table === 'workspace_smtp_deliveries') {
          const hash = String(kind === 'insert' ? values.operation_key_hash : filters.operation_key_hash)
          if (kind === 'insert') {
            if (state.failClaim) return { data: null, error: { code: '57014' } }
            if (state.deliveries.has(hash)) return { data: null, error: { code: '23505' } }
            state.deliveries.set(hash, { status: 'sending', provider_message_id: null })
            return { data: null, error: null }
          }
          if (kind === 'update') {
            state.deliveries.set(hash, { ...state.deliveries.get(hash), ...values })
            return { data: null, error: null }
          }
          return { data: state.deliveries.get(hash) ?? null, error: null }
        }
        if (table === 'workspace_smtp_connections') {
          const row = state.connection
          const matches = row !== null && Object.entries(filters).every(([column, value]) => row[column] === value)
          if (kind === 'update') {
            if (!matches) return { data: [], error: null }
            state.connection = { ...row, ...values }
            return { data: [state.connection], error: null }
          }
          if (kind === 'delete') {
            if (matches) state.connection = null
            return { data: null, error: null }
          }
          return { data: row, error: null }
        }
        return { data: null, error: null }
      }
      const builder = {
        select: () => builder,
        insert: (row: Row) => { kind = 'insert'; values = row; return builder },
        update: (row: Row) => { kind = 'update'; values = row; return builder },
        delete: () => { kind = 'delete'; return builder },
        eq: (column: string, value: unknown) => { filters[column] = value; return builder },
        limit: () => builder,
        maybeSingle: () => Promise.resolve(settle()),
        then: (resolve: (value: { data: unknown; error: unknown }) => unknown) => Promise.resolve(settle()).then(resolve),
      }
      return builder
    },
  }
  return admin
}

async function connected(overrides: Row = {}): Promise<State> {
  const encrypted = await encryptSmtpPassword(PASSWORD)
  return {
    connection: {
      workspace_id: WORKSPACE,
      host: 'mail.agency.com',
      port: 465,
      username: 'miri@agency.com',
      from_email: 'miri@agency.com',
      password_ciphertext: encrypted.ciphertext,
      password_iv: encrypted.iv,
      status: 'connected',
      last_error: null,
      last_error_at: null,
      last_sent_at: null,
      connected_by: OWNER_ID,
      connected_at: CONNECTED_AT,
      ...overrides,
    },
    deliveries: new Map(),
    memberships: [{ role: 'owner', status: 'active', email_normalized: 'owner@agency.com', workspaces: { is_default: false } }],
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

const rendered = () => json(200, { status: 'rendered', subject: 'Welcome to Agency', html: '<p>Start your onboarding</p>' })
const platformSent = () => json(200, { status: 'sent', provider_message_id: 'platform-1' })

async function expectError(run: () => Promise<unknown> | unknown, code: string): Promise<void> {
  try {
    await run()
  } catch (error) {
    assert(error instanceof HttpError && error.code === code, `expected ${code}, got ${(error as HttpError).code ?? error}`)
    return
  }
  throw new Error(`expected ${code}`)
}

Deno.test('the server name is taken as pasted and refused unless it is a public hostname', async () => {
  assert(normalizeSmtpHost(' SSL://Mail.Agency.com:465/ ') === 'mail.agency.com', 'scheme, case and the SSL port are dropped')
  assert(normalizeSmtpHost('gtxm1234.siteground.biz.') === 'gtxm1234.siteground.biz', 'trailing dot')
  await expectError(() => normalizeSmtpHost('mail.agency.com:587'), 'SMTP_PORT_UNSUPPORTED')
  for (const host of ['localhost', '127.0.0.1', '10.0.0.5', '[::1]', 'postgres.railway.internal', 'printer.local', 'mailserver', 'mail .agency.com', 'a@b.com', '']) {
    await expectError(() => normalizeSmtpHost(host), 'SMTP_HOST_INVALID')
  }
})

Deno.test('the sending address defaults to the sign-in when that is an address', async () => {
  const settings = normalizeSmtpSettings({ host: 'mail.agency.com', username: ' Miri@Agency.com ', password: ' secret ' })
  assert(settings.fromEmail === 'miri@agency.com' && settings.username === 'Miri@Agency.com', 'address from the username')
  assert(settings.password === 'secret' && settings.port === 465, 'password trimmed, SSL port')
  const separate = normalizeSmtpSettings({ host: 'mail.agency.com', username: 'miri', password: 'x', from_email: 'Hello@Agency.com' })
  assert(separate.fromEmail === 'hello@agency.com', 'a separate address is kept')
  await expectError(() => normalizeSmtpSettings({ host: 'mail.agency.com', username: 'miri', password: 'x' }), 'SMTP_FROM_INVALID')
  await expectError(() => normalizeSmtpSettings({ host: 'mail.agency.com', username: 'miri@agency.com', password: 'a\r\nb' }), 'INVALID_FIELD')
})

Deno.test('a name that leads inside a private network is never connected to', async () => {
  configure()
  const settings = normalizeSmtpSettings({ host: 'mail.agency.com', username: 'miri@agency.com', password: 'x' })
  for (const address of ['10.0.0.8', '127.0.0.1', '169.254.169.254', '192.168.1.4']) {
    const network = stubFetch([], address)
    const server = mailServer()
    try {
      assert(await smtpHostReach('mail.agency.com') === 'private', `${address} is private`)
      await expectError(() => checkSmtpMailbox(settings, { dial: server.dial }), 'SMTP_HOST_INVALID')
      assert(server.sessions.length === 0, 'no connection was opened')
    } finally {
      network.restore()
    }
  }
  const missing = stubFetch([], '')
  try {
    await expectError(() => checkSmtpMailbox(settings, { dial: mailServer().dial }), 'SMTP_HOST_INVALID')
  } finally {
    missing.restore()
  }
})

Deno.test('connecting signs in for real and says which part is wrong', async () => {
  configure()
  const settings = normalizeSmtpSettings({ host: 'mail.agency.com', username: 'miri@agency.com', password: 'x' })
  const network = stubFetch([])
  try {
    await checkSmtpMailbox(settings, { dial: mailServer().dial })
    await expectError(() => checkSmtpMailbox(settings, { dial: mailServer({ auth: '535 no\r\n' }).dial }), 'SMTP_LOGIN_REFUSED')
    await expectError(() => checkSmtpMailbox(settings, { dial: mailServer({ auth: '454 later\r\n' }).dial }), 'SMTP_SIGN_IN_UNAVAILABLE')
    await expectError(() => checkSmtpMailbox(settings, { dial: () => Promise.reject(new Error('refused')) }), 'SMTP_UNREACHABLE')
  } finally {
    network.restore()
  }
})

Deno.test('the connection goes to the address that was checked, not to a second lookup of the name', async () => {
  configure()
  const settings = normalizeSmtpSettings({ host: 'mail.agency.com', username: 'miri@agency.com', password: 'x' })
  const network = stubFetch([rendered], '35.214.10.10', '2600:1900:4000::10')
  const connecting = mailServer()
  const sending = mailServer()
  try {
    await checkSmtpMailbox(settings, { dial: connecting.dial })
    assert(
      JSON.stringify(connecting.dialled) === JSON.stringify([{ host: 'mail.agency.com', port: 465, address: '35.214.10.10' }]),
      `connecting dials the checked IPv4 address under the server's name: ${JSON.stringify(connecting.dialled)}`,
    )
    const state = await connected()
    const admin = fakeAdmin(state)
    const sender = await resolveWorkspaceSmtpSender(admin, WORKSPACE)
    assert(sender, 'in use')
    const result = await sendWorkspaceSmtpEmail(admin, WORKSPACE, sender, invitation, { dial: sending.dial })
    assert(result.status === 'sent' && result.sentVia === 'workspace_smtp', 'sent from the mailbox')
    assert(sending.dialled.length === 1 && sending.dialled[0].address === '35.214.10.10', 'sending dials the address checked just now')
  } finally {
    network.restore()
  }
})

Deno.test('a send whose server cannot be looked up opens no connection and goes from the platform mailbox', async () => {
  configure()
  for (const answer of ['fail', '', '10.0.0.8']) {
    const state = await connected()
    const admin = fakeAdmin(state)
    const network = stubFetch([rendered, platformSent], answer)
    const server = mailServer()
    try {
      const sender = await resolveWorkspaceSmtpSender(admin, WORKSPACE)
      assert(sender, 'in use')
      const result = await sendWorkspaceSmtpEmail(admin, WORKSPACE, sender, invitation, { dial: server.dial })
      assert(result.status === 'sent' && result.sentVia === 'platform', `${answer || 'no answer'}: the client still gets the email`)
      assert(server.dialled.length === 0, `${answer || 'no answer'}: no connection was opened`)
      assert(state.connection?.status === 'connected', `${answer || 'no answer'}: the mailbox stays connected`)
    } finally {
      network.restore()
    }
  }
})

Deno.test('a client email is rendered by the workflow and sent by the mailbox itself', async () => {
  configure()
  const state = await connected()
  const admin = fakeAdmin(state)
  const network = stubFetch([rendered])
  const server = mailServer()
  try {
    const sender = await resolveWorkspaceSmtpSender(admin, WORKSPACE)
    assert(sender, 'the mailbox is in use')
    const result = await sendWorkspaceSmtpEmail(admin, WORKSPACE, sender, invitation, { dial: server.dial })
    assert(result.status === 'sent' && result.sentVia === 'workspace_smtp', 'sent from the workspace mailbox')
    assert(/^<[0-9a-f-]{36}@agency\.com>$/u.test(result.providerMessageId ?? ''), 'the Message-ID is the receipt')

    assert(network.calls.length === 1, 'the workflow was asked once')
    assert(network.calls[0].headers['x-email-render-only'] === 'true', 'for the finished email, not a send')
    assert(JSON.parse(network.calls[0].body).idempotency_key === 'onboarding:op-1', 'under the same operation key')
    assert(!JSON.stringify(network.calls).includes(PASSWORD), 'the password never leaves for the workflow')

    const [session] = server.sessions
    assert(session.includes('MAIL FROM:<miri@agency.com>') && session.includes('RCPT TO:<client@example.com>'), 'the envelope')
    const body = session.find((line) => line.startsWith('BODY:')) ?? ''
    assert(body.includes('From: "Agency" <miri@agency.com>'), 'signed as the agency, from its own address')
    assert(body.includes('Reply-To: <hello@agency.com>'), 'replies go where the workspace asked')
    assert(body.includes('Subject: Welcome to Agency'), 'the workflow\'s subject')
    assert(body.includes(btoa('<p>Start your onboarding</p>')), 'the workflow\'s copy')

    assert([...state.deliveries.values()][0].status === 'sent', 'the delivery is recorded')
    assert(typeof state.connection?.last_sent_at === 'string', 'and the mailbox is shown to have sent')
  } finally {
    network.restore()
  }
})

Deno.test('a replay of an email the mailbox already sent sends nothing', async () => {
  configure()
  const state = await connected()
  const admin = fakeAdmin(state)
  const network = stubFetch([rendered])
  const server = mailServer()
  try {
    const sender = await resolveWorkspaceSmtpSender(admin, WORKSPACE)
    assert(sender, 'in use')
    const first = await sendWorkspaceSmtpEmail(admin, WORKSPACE, sender, invitation, { dial: server.dial })
    const second = await sendWorkspaceSmtpEmail(admin, WORKSPACE, sender, invitation, { dial: server.dial })
    assert(second.status === 'sent' && second.sentVia === 'workspace_smtp', 'answered as sent')
    assert(second.providerMessageId === first.providerMessageId, 'with the first receipt')
    assert(server.sessions.length === 1 && network.calls.length === 1, 'nothing was rendered or sent again')
  } finally {
    network.restore()
  }
})

Deno.test('a refused sign-in sends from the platform mailbox and asks the owner to reconnect, once', async () => {
  configure()
  const state = await connected()
  const admin = fakeAdmin(state)
  // render, the platform send, then the note to the owner
  const network = stubFetch([rendered, platformSent, platformSent])
  const server = mailServer({ auth: '535 5.7.8 bad credentials\r\n' })
  try {
    const sender = await resolveWorkspaceSmtpSender(admin, WORKSPACE)
    assert(sender, 'in use')
    const result = await sendWorkspaceSmtpEmail(admin, WORKSPACE, sender, invitation, { dial: server.dial })
    assert(result.status === 'sent' && result.sentVia === 'platform', 'the client still gets the email')
    assert(state.connection?.status === 'reconnect_needed' && state.connection.last_error === 'auth_refused', 'taken out of service')
    const events = network.calls.map((call) => JSON.parse(call.body).event)
    assert(events.includes('workspace.mailbox_reconnect_needed'), 'the owner is told')
    const fallback = network.calls.find((call) => !call.headers['x-email-render-only'] && JSON.parse(call.body).event === 'onboarding.invitation')
    assert(fallback && JSON.parse(fallback.body).idempotency_key === 'onboarding:op-1', 'the platform send keeps the operation key')
    assert([...state.deliveries.values()][0].status === 'platform', 'recorded as handed to the platform')
    assert(await resolveWorkspaceSmtpSender(admin, WORKSPACE) === null, 'the mailbox is not tried again')
  } finally {
    network.restore()
  }
})

Deno.test('a refused message keeps the connection and sends from the platform mailbox', async () => {
  configure()
  const state = await connected()
  const admin = fakeAdmin(state)
  const network = stubFetch([rendered, platformSent])
  try {
    const sender = await resolveWorkspaceSmtpSender(admin, WORKSPACE)
    assert(sender, 'in use')
    const result = await sendWorkspaceSmtpEmail(admin, WORKSPACE, sender, invitation, { dial: mailServer({ body: '550 daily limit\r\n' }).dial })
    assert(result.status === 'sent' && result.sentVia === 'platform', 'sent from the platform mailbox')
    assert(state.connection?.status === 'connected' && state.connection.last_error === 'smtp_refused', 'still connected, with a note')
  } finally {
    network.restore()
  }
})

Deno.test('a message that may have left is never sent a second time', async () => {
  configure()
  const state = await connected()
  const admin = fakeAdmin(state)
  const network = stubFetch([rendered])
  try {
    const sender = await resolveWorkspaceSmtpSender(admin, WORKSPACE)
    assert(sender, 'in use')
    const result = await sendWorkspaceSmtpEmail(admin, WORKSPACE, sender, invitation, { dial: mailServer({ body: null }).dial })
    assert(result.status === 'unknown' && result.code === 'DELIVERY_UNCONFIRMED', 'unknown, not failed')
    assert(network.calls.length === 1, 'the platform mailbox was not asked to send it too')
    const replay = await sendWorkspaceSmtpEmail(admin, WORKSPACE, sender, invitation, { dial: mailServer().dial })
    assert(replay.status === 'unknown' && network.calls.length === 1, 'and a replay does not send it either')
  } finally {
    network.restore()
  }
})

Deno.test('a workflow that cannot render yet sends from the platform mailbox, and nothing is sent twice', async () => {
  configure()
  const state = await connected()
  const admin = fakeAdmin(state)
  // An older workflow ignores the render header and sends.
  const network = stubFetch([platformSent])
  const server = mailServer()
  try {
    const sender = await resolveWorkspaceSmtpSender(admin, WORKSPACE)
    assert(sender, 'in use')
    const result = await sendWorkspaceSmtpEmail(admin, WORKSPACE, sender, invitation, { dial: server.dial })
    assert(result.status === 'sent' && result.sentVia === 'platform', 'read as a platform send')
    assert(server.sessions.length === 0, 'the mailbox was not asked as well')
    assert(state.connection?.last_sent_at === null, 'and is not credited with it')
  } finally {
    network.restore()
  }
})

Deno.test('a render the workflow refuses, or a claim that cannot be made, still sends the email', async () => {
  configure()
  const refused = await connected()
  const network = stubFetch([() => json(400, { code: 'UNKNOWN_MODE' }), platformSent])
  try {
    const admin = fakeAdmin(refused)
    const sender = await resolveWorkspaceSmtpSender(admin, WORKSPACE)
    assert(sender, 'in use')
    const result = await sendWorkspaceSmtpEmail(admin, WORKSPACE, sender, invitation, { dial: mailServer().dial })
    assert(result.status === 'sent' && result.sentVia === 'platform', 'sent the ordinary way')
  } finally {
    network.restore()
  }

  const unclaimed = { ...await connected(), failClaim: true }
  const second = stubFetch([platformSent])
  const server = mailServer()
  try {
    const admin = fakeAdmin(unclaimed)
    const sender = await resolveWorkspaceSmtpSender(admin, WORKSPACE)
    assert(sender, 'in use')
    const result = await sendWorkspaceSmtpEmail(admin, WORKSPACE, sender, invitation, { dial: server.dial })
    assert(result.status === 'sent' && server.sessions.length === 0, 'the platform mailbox sent it')
    assert(!second.calls[0].headers['x-email-render-only'], 'as an ordinary send')
  } finally {
    second.restore()
  }
})

Deno.test('a mailbox is used only while the person who connected it owns the workspace', async () => {
  configure()
  const handedOver = { ...await connected(), memberships: [{ role: 'admin', status: 'active', workspaces: { is_default: false } }] }
  assert(await resolveWorkspaceSmtpSender(fakeAdmin(handedOver), WORKSPACE) === null, 'a former owner\'s mailbox is not used')
  assert(handedOver.connection === null, 'and its password is forgotten')

  const unreadable = { ...await connected(), memberships: null }
  assert(await resolveWorkspaceSmtpSender(fakeAdmin(unreadable), WORKSPACE) === null, 'not used when ownership cannot be read')
  assert(unreadable.connection !== null, 'but not thrown away either')

  const waiting = await connected({ status: 'reconnect_needed', last_error: 'auth_refused' })
  assert(await resolveWorkspaceSmtpSender(fakeAdmin(waiting), WORKSPACE) === null, 'a refused mailbox waits for the owner')
})

Deno.test('sendWorkspaceEmail uses the mailbox for client-facing email only', async () => {
  configure()
  const state = await connected()
  const admin = fakeAdmin(state)
  const network = stubFetch([platformSent])
  try {
    // Addressed to the agency itself: the platform mailbox, whatever is connected.
    const result = await sendWorkspaceEmail(admin, WORKSPACE, { ...invitation, event: 'workspace.client_approved' })
    assert(result.status === 'sent' && result.sentVia === undefined, 'an ordinary platform send')
    assert(!network.calls[0].headers['x-email-render-only'], 'no render was asked for')
    assert(state.deliveries.size === 0, 'and nothing was claimed')
  } finally {
    network.restore()
  }
})

Deno.test('the test email goes from the mailbox to the mailbox and nowhere else', async () => {
  configure()
  const state = await connected()
  const admin = fakeAdmin(state)
  const network = stubFetch([])
  const server = mailServer()
  try {
    const test = await sendSmtpTestEmail(admin, WORKSPACE, { dial: server.dial })
    assert(test.status === 'sent' && test.reason === null, 'sent')
    const [session] = server.sessions
    assert(session.filter((line) => line.startsWith('RCPT TO:')).join() === 'RCPT TO:<miri@agency.com>', 'only to the connected address')
    assert(network.calls.length === 0, 'the workflow is not involved')
    assert(typeof state.connection?.last_sent_at === 'string', 'the card can show it worked')

    const failed = await sendSmtpTestEmail(admin, WORKSPACE, { dial: mailServer({ body: '552 quota\r\n' }).dial })
    assert(failed.status === 'failed' && failed.reason === 'smtp_refused', 'a refusal says why')

    state.connection = null
    const none = await sendSmtpTestEmail(admin, WORKSPACE, { dial: server.dial })
    assert(none.status === 'not_connected', 'nothing to test')
  } finally {
    network.restore()
  }
})
