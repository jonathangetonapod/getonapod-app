// A small SMTP client: enough to sign in to a mailbox's outgoing server and
// hand it one message.
//
// It exists because the answer to one question has to be exact: did the
// server take the message or not? A send that fails before the message body
// is handed over has definitely not gone out, and the platform mailbox can
// send it instead. A send that breaks after that point may have gone out, and
// sending again would give a client two copies. Every outcome below says
// which of the two it is.
//
// TLS from the first byte only (the "SSL" port, 465). Nothing, least of all
// the password, is ever written to a connection that is not encrypted.

export interface SmtpConnection {
  read(buffer: Uint8Array): Promise<number | null>
  write(data: Uint8Array): Promise<number>
  close(): void
}

export type SmtpDialer = (hostname: string, port: number, address?: string | null) => Promise<SmtpConnection>

export const dialSmtpTls: SmtpDialer = async (hostname, port, address) => {
  if (!address) return await Deno.connectTls({ hostname, port })
  // The address that was checked, not a second lookup of the name: a name can
  // answer differently the second time it is asked. TLS starts before a byte
  // is written, and the certificate is still checked against the name.
  const tcp = await Deno.connect({ hostname: address, port })
  // startTls takes the TCP connection over, so whichever is current is the
  // one to close when this fails.
  let open: { close(): void } = tcp
  try {
    const tls = await Deno.startTls(tcp, { hostname })
    open = tls
    // Finished here, so a certificate for some other name fails the dial
    // itself rather than whatever happens to touch the connection first.
    await tls.handshake()
    return tls
  } catch (error) {
    try {
      open.close()
    } catch {
      // Already closed.
    }
    throw error
  }
}

export interface SmtpServer {
  host: string
  port: number
  username: string
  password: string
  /** Where the name was checked to lead. Dialled in place of looking the name up again. */
  address?: string | null
}

export interface SmtpEnvelope {
  from: string
  to: string[]
  /** The complete message, headers and body, with CRLF line endings. */
  message: string
}

export type SmtpStage = 'connect' | 'greeting' | 'hello' | 'auth' | 'mail' | 'rcpt' | 'data' | 'body'

/**
 * 'auth'         the server refused the username and password
 * 'rejected'     the server answered and refused (a limit, a policy, a bad address)
 * 'unreachable'  the server could not be reached or did not speak SMTP
 * 'unknown'      the connection broke after the message was handed over
 */
export type SmtpFailure = 'auth' | 'rejected' | 'unreachable' | 'unknown'

export type SmtpOutcome =
  | { ok: true }
  | {
    ok: false
    kind: SmtpFailure
    stage: SmtpStage
    /** The server's reply code, when it gave one. */
    code: number | null
    /** False only when the message may have been delivered. */
    notSent: boolean
  }

export interface SmtpOptions {
  dial?: SmtpDialer
  /** The whole conversation, from connecting to the final reply. */
  timeoutMs?: number
  /** The name this client introduces itself by. */
  clientName?: string
}

const DEFAULT_TIMEOUT_MS = 12_000
const MAX_REPLY_BYTES = 16 * 1024
const encoder = new TextEncoder()
const decoder = new TextDecoder()

class SmtpTimeout extends Error {}

interface Reply { code: number; lines: string[] }

/** One conversation with a deadline every read and write answers to. */
class Session {
  private pending = ''
  constructor(private connection: SmtpConnection, private deadline: number) {}

  private async within<T>(work: Promise<T>): Promise<T> {
    const remaining = this.deadline - Date.now()
    if (remaining <= 0) throw new SmtpTimeout()
    let timer: number | undefined
    try {
      return await Promise.race([
        work,
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new SmtpTimeout()), remaining) }),
      ])
    } finally {
      clearTimeout(timer)
    }
  }

  async write(text: string): Promise<void> {
    const bytes = encoder.encode(text)
    let written = 0
    while (written < bytes.length) {
      written += await this.within(this.connection.write(bytes.subarray(written)))
    }
  }

  /** A whole reply: every `250-` continuation line up to the final `250 `. */
  async reply(): Promise<Reply> {
    const lines: string[] = []
    const chunk = new Uint8Array(2048)
    let received = 0
    for (;;) {
      let end = this.pending.indexOf('\n')
      while (end >= 0) {
        const line = this.pending.slice(0, end).replace(/\r$/u, '')
        this.pending = this.pending.slice(end + 1)
        const match = /^(\d{3})([ -])(.*)$/u.exec(line)
        if (!match) throw new Error('not an SMTP reply')
        lines.push(match[3])
        if (match[2] === ' ') return { code: Number(match[1]), lines }
        end = this.pending.indexOf('\n')
      }
      const count = await this.within(this.connection.read(chunk))
      if (count === null) throw new Error('connection closed')
      received += count
      if (received > MAX_REPLY_BYTES) throw new Error('reply too long')
      this.pending += decoder.decode(chunk.subarray(0, count), { stream: true })
    }
  }

  async command(line: string): Promise<Reply> {
    await this.write(`${line}\r\n`)
    return await this.reply()
  }
}

const toBase64 = (value: string): string => {
  let binary = ''
  for (const byte of encoder.encode(value)) binary += String.fromCharCode(byte)
  return btoa(binary)
}

/** An address fit to stand between angle brackets in a command. */
function commandAddress(value: string): string | null {
  return /^[^\s<>@]+@[^\s<>@]+$/u.test(value) && value.length <= 254 ? value : null
}

/** Lines that begin with a dot are doubled, so none of them ends the message early. */
export function dotStuff(message: string): string {
  return message.replace(/\r?\n/gu, '\r\n').replace(/^\./gmu, '..')
}

async function converse(
  server: SmtpServer,
  envelope: SmtpEnvelope | null,
  options: SmtpOptions,
): Promise<SmtpOutcome> {
  const deadline = Date.now() + (options.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  const dial = options.dial ?? dialSmtpTls
  let stage: SmtpStage = 'connect'
  let connection: SmtpConnection | null = null
  // Set the moment the server has agreed to receive the message itself.
  let handedOver = false
  const refuse = (kind: SmtpFailure, code: number | null): SmtpOutcome =>
    ({ ok: false, kind, stage, code, notSent: true })

  try {
    const dialing = dial(server.host, server.port, server.address ?? null)
    let timer: number | undefined
    try {
      connection = await Promise.race([
        dialing,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new SmtpTimeout()), Math.max(1, deadline - Date.now()))
        }),
      ])
    } catch (error) {
      // A connection that arrives after we stopped waiting is still ours to close.
      dialing.then((late) => late.close()).catch(() => undefined)
      throw error
    } finally {
      clearTimeout(timer)
    }
    const session = new Session(connection, deadline)

    stage = 'greeting'
    const greeting = await session.reply()
    if (greeting.code !== 220) return refuse('unreachable', greeting.code)

    stage = 'hello'
    const hello = await session.command(`EHLO ${options.clientName ?? 'getonapod.com'}`)
    if (hello.code !== 250) return refuse('unreachable', hello.code)
    const authLine = hello.lines.find((line) => /^AUTH[ =]/iu.test(line)) ?? ''
    const mechanisms = authLine.toUpperCase().split(/[ =]+/u).slice(1)

    stage = 'auth'
    let signedIn: Reply
    if (mechanisms.includes('PLAIN') || !mechanisms.includes('LOGIN')) {
      signedIn = await session.command(`AUTH PLAIN ${toBase64(`\u0000${server.username}\u0000${server.password}`)}`)
    } else {
      const askUser = await session.command('AUTH LOGIN')
      if (askUser.code !== 334) return refuse(askUser.code >= 500 ? 'auth' : 'rejected', askUser.code)
      const askPassword = await session.command(toBase64(server.username))
      if (askPassword.code !== 334) return refuse(askPassword.code >= 500 ? 'auth' : 'rejected', askPassword.code)
      signedIn = await session.command(toBase64(server.password))
    }
    if (signedIn.code !== 235) {
      // 4xx is the server being busy, not the password being wrong.
      return refuse(signedIn.code >= 500 ? 'auth' : 'rejected', signedIn.code)
    }

    if (envelope) {
      const from = commandAddress(envelope.from)
      const recipients = envelope.to.map(commandAddress)
      stage = 'mail'
      if (!from || recipients.length === 0 || recipients.some((address) => !address)) return refuse('rejected', null)
      const mail = await session.command(`MAIL FROM:<${from}>`)
      if (mail.code !== 250) return refuse('rejected', mail.code)

      stage = 'rcpt'
      for (const recipient of recipients) {
        const rcpt = await session.command(`RCPT TO:<${recipient}>`)
        if (rcpt.code !== 250 && rcpt.code !== 251) return refuse('rejected', rcpt.code)
      }

      stage = 'data'
      const data = await session.command('DATA')
      if (data.code !== 354) return refuse('rejected', data.code)

      stage = 'body'
      handedOver = true
      await session.write(`${dotStuff(envelope.message).replace(/(\r\n)?$/u, '\r\n')}.\r\n`)
      const accepted = await session.reply()
      // The server read the message and said no: it has not been sent.
      if (accepted.code !== 250) return refuse('rejected', accepted.code)
    }

    // Courtesy only. The message is already accepted (or the sign-in proven).
    await session.write('QUIT\r\n').catch(() => undefined)
    return { ok: true }
  } catch {
    return handedOver
      ? { ok: false, kind: 'unknown', stage, code: null, notSent: false }
      : { ok: false, kind: 'unreachable', stage, code: null, notSent: true }
  } finally {
    try {
      connection?.close()
    } catch {
      // Already closed.
    }
  }
}

/** Sign in and leave. Proves the server, the username and the password. */
export async function verifySmtpLogin(server: SmtpServer, options: SmtpOptions = {}): Promise<SmtpOutcome> {
  return await converse(server, null, options)
}

export async function sendSmtpMessage(
  server: SmtpServer,
  envelope: SmtpEnvelope,
  options: SmtpOptions = {},
): Promise<SmtpOutcome> {
  return await converse(server, envelope, options)
}

// ---------------------------------------------------------------------------
// The message itself.
// ---------------------------------------------------------------------------

const oneLine = (value: string): string => value.replace(/[\r\n\t]+/gu, ' ').trim()

/** RFC 2047: plain when it can be, base64 encoded-words when it cannot. */
export function encodeHeaderText(value: string): string {
  const text = oneLine(value)
  if (/^[\x20-\x7e]*$/u.test(text)) return text
  const words: string[] = []
  let chunk = ''
  let size = 0
  // Whole characters only: an encoded-word must not end inside one.
  for (const character of text) {
    const bytes = encoder.encode(character).length
    if (size + bytes > 39) {
      words.push(`=?UTF-8?B?${toBase64(chunk)}?=`)
      chunk = ''
      size = 0
    }
    chunk += character
    size += bytes
  }
  if (chunk) words.push(`=?UTF-8?B?${toBase64(chunk)}?=`)
  return words.join('\r\n ')
}

function mailbox(address: string, name: string | null | undefined): string {
  const display = oneLine(name ?? '').replace(/["\\]/gu, '')
  if (!display) return `<${address}>`
  return /^[\x20-\x7e]*$/u.test(display) ? `"${display}" <${address}>` : `${encodeHeaderText(display)} <${address}>`
}

const base64Lines = (value: string): string => toBase64(value).replace(/.{76}/gu, '$&\r\n').replace(/\r\n$/u, '')

/** A readable plain-text reading of an HTML email, for the text alternative. */
export function textFromHtml(html: string): string {
  return html
    .replace(/<(style|script|head)\b[\s\S]*?<\/\1>/giu, '')
    .replace(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/giu, (_, href: string, label: string) => {
      const text = label.replace(/<[^>]+>/gu, '').trim()
      return text && text !== href ? `${text} (${href})` : href
    })
    .replace(/<br\s*\/?>/giu, '\n')
    .replace(/<\/(p|div|tr|h[1-6]|li|table)>/giu, '\n')
    .replace(/<[^>]+>/gu, '')
    .replace(/&nbsp;/gu, ' ')
    .replace(/&amp;/gu, '&')
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&quot;/gu, '"')
    .replace(/&#39;/gu, "'")
    .replace(/[ \t]+\n/gu, '\n')
    .replace(/\n{3,}/gu, '\n\n')
    .trim()
}

export interface MimeMessageInput {
  from: string
  fromName?: string | null
  to: string[]
  replyTo?: string | null
  subject: string
  html?: string | null
  text?: string | null
  /** Injected in tests. */
  now?: Date
  messageId?: string
}

/** A complete message and the Message-ID it carries. */
export function buildMimeMessage(input: MimeMessageInput): { message: string; messageId: string } {
  const domain = input.from.slice(input.from.lastIndexOf('@') + 1)
  const messageId = input.messageId ?? `<${crypto.randomUUID()}@${domain}>`
  const html = input.html?.trim() ? input.html : null
  const text = input.text?.trim() ? input.text : html ? textFromHtml(html) : ''
  const headers = [
    `From: ${mailbox(input.from, input.fromName)}`,
    `To: ${input.to.map((address) => `<${address}>`).join(', ')}`,
    ...(input.replyTo ? [`Reply-To: <${input.replyTo}>`] : []),
    `Subject: ${encodeHeaderText(input.subject)}`,
    `Date: ${(input.now ?? new Date()).toUTCString().replace(/GMT$/u, '+0000')}`,
    `Message-ID: ${messageId}`,
    'MIME-Version: 1.0',
  ]
  const part = (type: string, body: string) =>
    [`Content-Type: ${type}; charset=UTF-8`, 'Content-Transfer-Encoding: base64', '', base64Lines(body)].join('\r\n')

  if (!html) {
    return { message: [...headers, part('text/plain', text)].join('\r\n') + '\r\n', messageId }
  }
  const boundary = `=_goap_${crypto.randomUUID().replace(/-/gu, '')}`
  const message = [
    ...headers,
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    part('text/plain', text),
    `--${boundary}`,
    part('text/html', html),
    `--${boundary}--`,
    '',
  ].join('\r\n')
  return { message, messageId }
}
