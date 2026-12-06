import { callerAddress, hashSourceIp } from './sourceIp.ts'

function assertEquals(actual: unknown, expected: unknown): void {
  if (actual !== expected) {
    throw new Error(`expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`)
  }
}

const request = (headers: Record<string, string>) => new Request('https://example.test/', { headers })

Deno.test('the edge-set address wins over the forwarded chain', () => {
  assertEquals(callerAddress(request({ 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': '1.1.1.1' })), '203.0.113.9')
})

Deno.test('only the last forwarded entry is trusted, so a caller cannot pick their bucket', () => {
  assertEquals(callerAddress(request({ 'x-forwarded-for': '6.6.6.6, 198.51.100.4' })), '198.51.100.4')
})

Deno.test('no address header means no address', async () => {
  assertEquals(callerAddress(request({})), null)
  assertEquals(await hashSourceIp(request({}), 'scope'), null)
})

Deno.test('hashes differ by scope, so one endpoint cannot be counted against another', async () => {
  const req = request({ 'cf-connecting-ip': '203.0.113.9' })
  const first = await hashSourceIp(req, 'a')
  const second = await hashSourceIp(req, 'b')
  assertEquals(typeof first === 'string' && first.length === 64, true)
  assertEquals(first === second, false)
})
