import {
  buildMimeMessage,
  dotStuff,
  encodeHeaderText,
  sendSmtpMessage,
  type SmtpConnection,
  textFromHtml,
  verifySmtpLogin,
} from './smtpClient.ts'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

const SERVER = { host: 'mail.agency.com', port: 465, username: 'miri@agency.com', password: 'p@ss word' }
const encoder = new TextEncoder()
const decoder = new TextDecoder()

/**
 * A mail server that answers by script. `replies` maps the start of a client
 * line to what the server says back; the body of a message is answered by the
 * 'BODY' entry. A reply of null hangs up instead of answering.
 */
function fakeServer(replies: Record<string, string | null>, greeting: string | null = '220 mail.agency.com ESMTP\r\n') {
  const received: string[] = []
  const outbox: Array<string | null> = greeting === null ? [null] : [greeting]
  let inBody = false
  let closed = false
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
        if (inBody) {
          const end = buffered.indexOf('\r\n.\r\n')
          if (end < 0) break
          received.push(`BODY:${buffered.slice(0, end)}`)
          buffered = buffered.slice(end + 5)
          inBody = false
          outbox.push(replies.BODY === undefined ? '250 queued\r\n' : replies.BODY)
          continue
        }
        const end = buffered.indexOf('\r\n')
        if (end < 0) break
        const line = buffered.slice(0, end)
        buffered = buffered.slice(end + 2)
        received.push(line)
        if (line === 'QUIT') continue
        const key = Object.keys(replies).find((prefix) => prefix !== 'BODY' && line.startsWith(prefix))
        const reply = key === undefined ? '250 ok\r\n' : replies[key]
        if (line === 'DATA' && reply?.startsWith('354')) inBody = true
        outbox.push(reply)
      }
      return Promise.resolve(data.length)
    },
    close() { closed = true },
  }
  return { dial: () => Promise.resolve(connection), received, isClosed: () => closed }
}

const HAPPY = {
  EHLO: '250-mail.agency.com\r\n250-SIZE 52428800\r\n250 AUTH PLAIN LOGIN\r\n',
  'AUTH PLAIN': '235 2.7.0 accepted\r\n',
  DATA: '354 go ahead\r\n',
}

const ENVELOPE = { from: 'miri@agency.com', to: ['client@example.com'], message: 'Subject: hi\r\n\r\nhello\r\n' }

Deno.test('a sign-in check signs in and leaves without sending anything', async () => {
  const server = fakeServer(HAPPY)
  const outcome = await verifySmtpLogin(SERVER, { dial: server.dial })
  assert(outcome.ok, 'signed in')
  assert(server.received[0] === 'EHLO getonapod.com', 'introduces itself')
  const auth = server.received[1]
  assert(auth === `AUTH PLAIN ${btoa('\u0000miri@agency.com\u0000p@ss word')}`, 'the username and password, once, base64')
  assert(!server.received.some((line) => line.startsWith('MAIL') || line === 'DATA'), 'no message')
  assert(server.isClosed(), 'the connection is closed')
})

Deno.test('a message is handed over and accepted', async () => {
  const server = fakeServer(HAPPY)
  const outcome = await sendSmtpMessage(SERVER, ENVELOPE, { dial: server.dial })
  assert(outcome.ok, 'sent')
  assert(server.received.includes('MAIL FROM:<miri@agency.com>'), 'envelope sender')
  assert(server.received.includes('RCPT TO:<client@example.com>'), 'envelope recipient')
  assert(server.received.some((line) => line === 'BODY:Subject: hi\r\n\r\nhello'), 'the message, ended once')
})

Deno.test('a server that only offers LOGIN is signed in to that way', async () => {
  const server = fakeServer({
    EHLO: '250-mail.agency.com\r\n250 AUTH LOGIN\r\n',
    'AUTH LOGIN': '334 VXNlcm5hbWU6\r\n',
    [btoa('miri@agency.com')]: '334 UGFzc3dvcmQ6\r\n',
    [btoa('p@ss word')]: '235 ok\r\n',
  })
  const outcome = await verifySmtpLogin(SERVER, { dial: server.dial })
  assert(outcome.ok, 'signed in with LOGIN')
})

Deno.test('a refused password is an auth failure and nothing was sent', async () => {
  const server = fakeServer({ ...HAPPY, 'AUTH PLAIN': '535 5.7.8 authentication failed\r\n' })
  const outcome = await sendSmtpMessage(SERVER, ENVELOPE, { dial: server.dial })
  assert(outcome.ok === false && outcome.kind === 'auth' && outcome.code === 535 && outcome.notSent, 'auth refused, not sent')
  assert(!server.received.some((line) => line.startsWith('MAIL')), 'stops at the refusal')
})

Deno.test('a busy server at sign-in is not a wrong password', async () => {
  const server = fakeServer({ ...HAPPY, 'AUTH PLAIN': '454 4.7.0 temporary failure\r\n' })
  const outcome = await verifySmtpLogin(SERVER, { dial: server.dial })
  assert(outcome.ok === false && outcome.kind === 'rejected', 'temporary, not auth')
})

Deno.test('a refused recipient or sender is a rejection and nothing was sent', async () => {
  const refusals: Array<Record<string, string>> = [{ 'MAIL FROM': '550 not your address\r\n' }, { 'RCPT TO': '550 no such user\r\n' }, { DATA: '451 try later\r\n' }]
  for (const refusal of refusals) {
    const outcome = await sendSmtpMessage(SERVER, ENVELOPE, { dial: fakeServer({ ...HAPPY, ...refusal }).dial })
    assert(outcome.ok === false && outcome.kind === 'rejected' && outcome.notSent, 'rejected before the body')
  }
})

Deno.test('a message the server reads and refuses has not been sent', async () => {
  const outcome = await sendSmtpMessage(SERVER, ENVELOPE, { dial: fakeServer({ ...HAPPY, BODY: '552 over quota\r\n' }).dial })
  assert(outcome.ok === false && outcome.kind === 'rejected' && outcome.code === 552 && outcome.notSent, 'refused after reading')
})

Deno.test('a connection lost after the message was handed over is unknown, never "not sent"', async () => {
  const outcome = await sendSmtpMessage(SERVER, ENVELOPE, { dial: fakeServer({ ...HAPPY, BODY: null }).dial })
  assert(outcome.ok === false && outcome.kind === 'unknown' && outcome.notSent === false, 'may have been delivered')
})

Deno.test('an unreachable or silent server is unreachable and nothing was sent', async () => {
  const refused = await sendSmtpMessage(SERVER, ENVELOPE, { dial: () => Promise.reject(new Error('connection refused')) })
  assert(refused.ok === false && refused.kind === 'unreachable' && refused.stage === 'connect' && refused.notSent, 'no connection')

  const hungUp = await sendSmtpMessage(SERVER, ENVELOPE, { dial: fakeServer(HAPPY, null).dial })
  assert(hungUp.ok === false && hungUp.kind === 'unreachable' && hungUp.notSent, 'no greeting')

  const notMail = await sendSmtpMessage(SERVER, ENVELOPE, { dial: fakeServer(HAPPY, 'HTTP/1.1 400 Bad Request\r\n').dial })
  assert(notMail.ok === false && notMail.kind === 'unreachable', 'not a mail server')

  const never: SmtpConnection = { read: () => new Promise(() => {}), write: (data) => Promise.resolve(data.length), close() {} }
  const slow = await sendSmtpMessage(SERVER, ENVELOPE, { dial: () => Promise.resolve(never), timeoutMs: 30 })
  assert(slow.ok === false && slow.kind === 'unreachable' && slow.notSent, 'a server that never greets times out')
})

Deno.test('an address that could carry a second command is refused before it is written', async () => {
  const server = fakeServer(HAPPY)
  const outcome = await sendSmtpMessage(SERVER, { ...ENVELOPE, to: ['client@example.com>\r\nRCPT TO:<other@example.com'] }, { dial: server.dial })
  assert(outcome.ok === false && outcome.notSent, 'refused')
  assert(!server.received.some((line) => line.includes('other@example.com')), 'never reaches the wire')
})

Deno.test('a line that starts with a dot cannot end the message early', () => {
  assert(dotStuff('one\r\n.\r\ntwo\n.three') === 'one\r\n..\r\ntwo\r\n..three', 'dots doubled, line endings normalized')
})

Deno.test('headers stay plain when they can and are encoded when they cannot', () => {
  assert(encodeHeaderText('Your shortlist is ready') === 'Your shortlist is ready', 'ASCII untouched')
  assert(encodeHeaderText('one\r\nBcc: x@y.z') === 'one Bcc: x@y.z', 'no new header can be smuggled in')
  const encoded = encodeHeaderText('Café – votre sélection est prête, à bientôt sur le podcast')
  assert(encoded.split('\r\n ').every((word) => /^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=$/u.test(word) && word.length <= 75), 'encoded-words within the limit')
  const decoded = encoded.split('\r\n ').map((word) => decoder.decode(Uint8Array.from(atob(word.slice(10, -2)), (c) => c.charCodeAt(0)))).join('')
  assert(decoded === 'Café – votre sélection est prête, à bientôt sur le podcast', 'round trips')
})

Deno.test('a message carries both alternatives, the reply address and one Message-ID', () => {
  const { message, messageId } = buildMimeMessage({
    from: 'miri@agency.com',
    fromName: 'Amplify "Match"',
    to: ['client@example.com'],
    replyTo: 'hello@agency.com',
    subject: 'Your shortlist is ready',
    html: '<p>Hello <a href="https://agency.com/x">open it</a></p>',
    now: new Date('2026-12-21T10:00:00Z'),
  })
  assert(/^<[0-9a-f-]{36}@agency\.com>$/u.test(messageId), 'a Message-ID at the sender domain')
  assert(message.includes('From: "Amplify Match" <miri@agency.com>\r\n'), 'display name, quotes removed')
  assert(message.includes('To: <client@example.com>\r\n'), 'recipient')
  assert(message.includes('Reply-To: <hello@agency.com>\r\n'), 'reply address')
  assert(message.includes('Date: Mon, 21 Dec 2026 10:00:00 +0000\r\n'), 'date')
  assert(message.includes('Content-Type: multipart/alternative; boundary="'), 'two alternatives')
  assert(message.includes(btoa('Hello open it (https://agency.com/x)')), 'a text reading of the HTML')
  assert(message.includes(btoa('<p>Hello <a href="https://agency.com/x">open it</a></p>')), 'the HTML itself')
  assert(!/[^\r]\n/u.test(message), 'CRLF line endings only')
  assert(message.split('\r\n').every((line) => line.length <= 200), 'no overlong line')
})

Deno.test('a plain-text message has no HTML part', () => {
  const { message } = buildMimeMessage({ from: 'a@b.co', to: ['a@b.co'], subject: 'Test', text: 'Just text' })
  assert(message.includes('Content-Type: text/plain; charset=UTF-8'), 'plain')
  assert(!message.includes('multipart'), 'single part')
  assert(message.includes('From: <a@b.co>'), 'no display name')
})

Deno.test('the text reading drops styles and keeps links', () => {
  assert(textFromHtml('<style>p{color:red}</style><p>Hi&nbsp;there</p><p>A &amp; B<br>next</p>') === 'Hi there\nA & B\nnext', 'readable text')
})
