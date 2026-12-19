import { webcrypto } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { appEmailConfigured, sendAppEmail } from './appEmail.ts'

describe('sendAppEmail', () => {
  const env = new Map<string, string>()
  const fetchMock = vi.fn()

  function stubDeno(values: Record<string, string>) {
    env.clear()
    for (const [key, value] of Object.entries(values)) env.set(key, value)
    vi.stubGlobal('Deno', { env: { get: (key: string) => env.get(key) } })
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('crypto', webcrypto)
    fetchMock.mockReset()
  }

  const configured = {
    N8N_EMAIL_WEBHOOK_URL: 'https://n8n.example.test/webhook/goap-email',
    N8N_EMAIL_WEBHOOK_SECRET: 'shared-secret',
  }

  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })

  afterEach(() => vi.unstubAllGlobals())

  it('does not report success when a sent-looking body explicitly reports failure', async () => {
    stubDeno(configured)
    fetchMock.mockResolvedValue(reply(200, { status: 'sent', provider_message_id: 'gm_1', success: false }))
    await expect(sendAppEmail({ event: 'portal.invite', to: ['a@example.com'], data: {} }))
      .resolves.toMatchObject({ status: 'unknown', retryable: false })
  })

  it('skips without calling out when the webhook is not configured', async () => {
    stubDeno({ N8N_EMAIL_WEBHOOK_SECRET: 'shared-secret' })
    expect(appEmailConfigured()).toBe(false)
    await expect(sendAppEmail({ event: 'portal.invite', to: ['a@example.com'], data: {} }))
      .resolves.toMatchObject({ status: 'skipped', reason: 'not_configured' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('refuses a webhook that is not https', () => {
    stubDeno({ ...configured, N8N_EMAIL_WEBHOOK_URL: 'http://n8n.example.test/webhook/goap-email' })
    expect(appEmailConfigured()).toBe(false)
  })

  it('posts the event with the shared secret and cleaned recipients and sender', async () => {
    stubDeno(configured)
    fetchMock.mockResolvedValue(reply(200, { status: 'sent', provider_message_id: 'gm_1' }))
    await expect(sendAppEmail({
      event: 'client.booking_confirmed',
      to: ['a@example.com', 'a@example.com', 'not an address'],
      senderName: 'Acme "Pods"\r\nBcc: x@evil.test',
      replyTo: 'bad reply',
      idempotencyKey: 'client-notification:w:c:booking:1:booked',
      data: { show_name: 'The Show' },
    })).resolves.toEqual({ status: 'sent', providerMessageId: 'gm_1', error: null, retryable: false })

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://n8n.example.test/webhook/goap-email')
    expect(init.headers['x-webhook-secret']).toBe('shared-secret')
    expect(JSON.parse(init.body)).toEqual({
      event: 'client.booking_confirmed',
      idempotency_key: 'client-notification:w:c:booking:1:booked',
      to: ['a@example.com'],
      reply_to: null,
      sender_name: 'Acme Pods  Bcc: x@evil.test',
      data: { show_name: 'The Show' },
    })
  })

  it('keeps identical unkeyed content stable across retries', async () => {
    stubDeno(configured)
    fetchMock.mockResolvedValue(reply(200, { status: 'sent', provider_message_id: 'gm_2' }))
    await sendAppEmail({ event: 'portal.password_reset', to: ['a@example.com'], data: {} })
    await sendAppEmail({ event: 'portal.password_reset', to: ['a@example.com'], data: {} })
    const keys = fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body).idempotency_key)
    expect(keys[0]).toMatch(/^portal\.password_reset:/u)
    expect(keys[0]).toBe(keys[1])
  })

  it('retries only an explicit pre-send failure', async () => {
    stubDeno(configured)
    fetchMock.mockResolvedValueOnce(reply(503, { status: 'failed', error: 'provider_unavailable', code: 'DELIVERY_NOT_ATTEMPTED', retryable: true }))
    await expect(sendAppEmail({ event: 'portal.invite', to: ['a@example.com'], data: {} }))
      .resolves.toMatchObject({ status: 'failed', retryable: true })

    for (const status of [400, 401, 410, 422]) {
      fetchMock.mockResolvedValueOnce(reply(status, { status: 'failed', error: 'x' }))
      await expect(sendAppEmail({ event: 'portal.invite', to: ['a@example.com'], data: {} }))
        .resolves.toMatchObject({ status: 'failed', retryable: false })
    }
  })

  it('never treats a timeout as retryable, because the email may have left', async () => {
    stubDeno(configured)
    fetchMock.mockRejectedValue(new DOMException('timed out', 'TimeoutError'))
    await expect(sendAppEmail({ event: 'portal.invite', to: ['a@example.com'], data: {} }))
      .resolves.toMatchObject({ status: 'unknown', retryable: false, code: 'DELIVERY_UNCONFIRMED' })
  })

  it('does not count a 200 without a sent status as delivered', async () => {
    stubDeno(configured)
    fetchMock.mockResolvedValue(reply(200, { ok: true }))
    await expect(sendAppEmail({ event: 'portal.invite', to: ['a@example.com'], data: {} }))
      .resolves.toMatchObject({ status: 'unknown' })
  })

  it.each([200, 409, 503])('preserves delivery unknown from the body on HTTP %s', async (status) => {
    stubDeno(configured)
    fetchMock.mockResolvedValue(reply(status, { code: 'DELIVERY_UNCONFIRMED', status: 'unknown' }))
    const result = await sendAppEmail({ event: 'portal.invite', to: ['a@example.com'], data: {} })
    expect(result).toMatchObject({ status: 'unknown', code: 'DELIVERY_UNCONFIRMED', retryable: false })
    expect(result.error).toMatch(/Check delivery before sending another message/)
    expect(result.error).not.toMatch(/reject/i)
  })

  it('does not assume a generic 503 or 409 is a rejection or safe retry', async () => {
    stubDeno(configured)
    for (const status of [409, 500, 503]) {
      fetchMock.mockResolvedValue(reply(status, { error: 'unavailable' }))
      await expect(sendAppEmail({ event: 'portal.invite', to: ['a@example.com'], data: {} }))
        .resolves.toMatchObject({ status: 'unknown', retryable: false })
    }
  })

  it('preserves key conflicts without retrying', async () => {
    stubDeno(configured)
    fetchMock.mockResolvedValue(reply(409, { code: 'IDEMPOTENCY_CONFLICT' }))
    await expect(sendAppEmail({ event: 'portal.invite', to: ['a@example.com'], data: {} }))
      .resolves.toMatchObject({ status: 'failed', code: 'IDEMPOTENCY_CONFLICT', retryable: false })
  })

  it('never truncates explicit operation keys', async () => {
    stubDeno(configured)
    fetchMock.mockResolvedValue(reply(200, { status: 'sent', provider_message_id: 'ok' }))
    const key = 'x'.repeat(450)
    await sendAppEmail({ event: 'portal.invite', to: ['a@example.com'], data: {}, idempotencyKey: key })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).idempotency_key).toBe(key)
    fetchMock.mockClear()
    await sendAppEmail({ event: 'portal.invite', to: ['a@example.com'], data: {}, idempotencyKey: 'x'.repeat(501) })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  describe('with a workspace Gmail sender', () => {
    const gmail = { address: 'Owner@Agency.com', accessToken: 'ya29.a-short-lived-access-token' }
    const send = (extra: Record<string, unknown> = {}) => sendAppEmail({
      event: 'onboarding.invitation',
      to: ['client@example.com'],
      idempotencyKey: 'onboarding:op-1',
      data: { url: 'https://getonapod.com/onboarding/x' },
      ...extra,
    })

    it('offers the mailbox in headers and leaves the body exactly as it is without one', async () => {
      stubDeno(configured)
      fetchMock.mockImplementation(() => Promise.resolve(reply(200, { status: 'sent', provider_message_id: 'gm_1', sent_via: 'workspace_gmail' })))
      await send()
      await expect(send({ gmail })).resolves.toEqual({
        status: 'sent', providerMessageId: 'gm_1', error: null, retryable: false, sentVia: 'workspace_gmail',
      })
      const [plain, offered] = fetchMock.mock.calls.map(([, init]) => init)
      expect(offered.headers['x-gmail-access-token']).toBe('ya29.a-short-lived-access-token')
      expect(offered.headers['x-gmail-send-as']).toBe('Owner@Agency.com')
      expect(plain.headers).not.toHaveProperty('x-gmail-access-token')
      // The body is what the workflow compares for idempotency: a retry with a
      // fresh token, or after a disconnect, must be the same request.
      expect(offered.body).toBe(plain.body)
      expect(offered.body).not.toContain('ya29')
    })

    it('reports the platform mailbox and what Gmail refused with', async () => {
      stubDeno(configured)
      fetchMock.mockResolvedValue(reply(200, { status: 'sent', provider_message_id: 'gm_1', sent_via: 'platform', gmail_error: 429 }))
      await expect(send({ gmail })).resolves.toMatchObject({ status: 'sent', sentVia: 'platform', gmailError: 429 })
    })

    it('reads a workflow that knows nothing of the headers as the platform mailbox', async () => {
      stubDeno(configured)
      fetchMock.mockResolvedValue(reply(200, { status: 'sent', provider_message_id: 'gm_1' }))
      const result = await send({ gmail })
      expect(result).toMatchObject({ status: 'sent', sentVia: 'platform' })
      expect(result).not.toHaveProperty('gmailError')
    })

    it('never turns a malformed token or address into a header', async () => {
      stubDeno(configured)
      fetchMock.mockImplementation(() => Promise.resolve(reply(200, { status: 'sent', provider_message_id: 'gm_1' })))
      await send({ gmail: { address: 'owner@agency.com', accessToken: 'ya29.token-with-a\r\nX-Injected: header' } })
      await send({ gmail: { address: 'not an address', accessToken: gmail.accessToken } })
      for (const [, init] of fetchMock.mock.calls) {
        expect(init.headers).not.toHaveProperty('x-gmail-access-token')
        expect(init.headers).not.toHaveProperty('x-gmail-send-as')
      }
    })

    it('keeps an uncertain delivery uncertain rather than assuming a fallback', async () => {
      stubDeno(configured)
      fetchMock.mockRejectedValue(new Error('timeout'))
      await expect(send({ gmail })).resolves.toMatchObject({ status: 'unknown', retryable: false, code: 'DELIVERY_UNCONFIRMED' })
    })
  })

  it('fails without calling out when no recipient is valid', async () => {
    stubDeno(configured)
    await expect(sendAppEmail({ event: 'portal.invite', to: ['nope'], data: {} }))
      .resolves.toMatchObject({ status: 'failed', retryable: false })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('email leaves only through the n8n workflow', () => {
  const functionsRoot = join(__dirname, '..')

  function sources(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name)
      if (statSync(path).isDirectory()) return sources(path)
      return path.endsWith('.ts') && !path.endsWith('.test.ts') ? [path] : []
    })
  }

  it('has no edge function calling an email provider directly', () => {
    const offenders = sources(functionsRoot)
      .filter((path) => /api\.resend\.com|RESEND_API_KEY|gmail\.googleapis\.com/u.test(readFileSync(path, 'utf8')))
      .map((path) => path.slice(functionsRoot.length + 1))
    expect(offenders).toEqual([])
  })
})
