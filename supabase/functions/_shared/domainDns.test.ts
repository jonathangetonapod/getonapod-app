import { assertEquals, assertRejects } from 'https://deno.land/std@0.168.0/testing/asserts.ts'

import { hostnamePointsAt, pointsAt, readDnsAnswers } from './domainDns.ts'

const none = { aliases: [], addresses: [] }

Deno.test('readDnsAnswers keeps aliases and addresses and ignores the rest', () => {
  assertEquals(
    readDnsAnswers({
      Status: 0,
      Answer: [
        { name: 'podcasts.agency.com', type: 5, data: 'SSL.GetOnAPod.com.' },
        { name: 'ssl.getonapod.com', type: 1, data: '104.18.1.1' },
        { name: 'ssl.getonapod.com', type: 28, data: '2606:4700::1' },
        { name: 'agency.com', type: 16, data: '"v=spf1"' },
        { type: 'broken' },
      ],
    }),
    { aliases: ['ssl.getonapod.com'], addresses: ['104.18.1.1', '2606:4700::1'] },
  )
  assertEquals(readDnsAnswers({ Status: 3 }), none)
  assertEquals(readDnsAnswers(null), none)
})

Deno.test('pointsAt recognises an alias and a shared address, and nothing else', () => {
  const target = { aliases: [], addresses: ['104.18.1.1'] }
  assertEquals(pointsAt({ aliases: ['ssl.getonapod.com'], addresses: [] }, 'ssl.getonapod.com.', target), true)
  // The alias is hidden behind a proxy, but it ends at the same place.
  assertEquals(pointsAt({ aliases: [], addresses: ['104.18.1.1'] }, 'ssl.getonapod.com', target), true)
  assertEquals(pointsAt({ aliases: ['shops.myshopify.com'], addresses: ['23.227.38.74'] }, 'ssl.getonapod.com', target), false)
  // A name with no records is a fresh setup.
  assertEquals(pointsAt(none, 'ssl.getonapod.com', target), false)
  // A target with no addresses must not match a hostname with none either.
  assertEquals(pointsAt(none, 'ssl.getonapod.com', none), false)
})

const resolver = (records: Record<string, unknown>): typeof fetch => (input) => {
  const url = new URL(String(input))
  const key = `${url.searchParams.get('name')} ${url.searchParams.get('type')}`
  const payload = records[key] ?? { Status: 3 }
  return Promise.resolve(new Response(JSON.stringify(payload), { status: 200 }))
}

Deno.test('hostnamePointsAt is false for a name nobody has set up', async () => {
  const fetcher = resolver({ 'ssl.getonapod.com A': { Status: 0, Answer: [{ type: 1, data: '104.18.1.1' }] } })
  assertEquals(await hostnamePointsAt('podcasts.agency.com', 'ssl.getonapod.com', fetcher), false)
})

Deno.test('hostnamePointsAt is true for a record left pointing here', async () => {
  const fetcher = resolver({
    'podcasts.agency.com A': {
      Status: 0,
      Answer: [{ type: 5, data: 'ssl.getonapod.com.' }, { type: 1, data: '104.18.1.1' }],
    },
    'ssl.getonapod.com A': { Status: 0, Answer: [{ type: 1, data: '104.18.1.1' }] },
  })
  assertEquals(await hostnamePointsAt('podcasts.agency.com', 'ssl.getonapod.com', fetcher), true)
})

Deno.test('hostnamePointsAt refuses to guess when the resolver fails', async () => {
  const servfail: typeof fetch = () => Promise.resolve(new Response(JSON.stringify({ Status: 2 }), { status: 200 }))
  await assertRejects(() => hostnamePointsAt('podcasts.agency.com', 'ssl.getonapod.com', servfail))
  const down: typeof fetch = () => Promise.resolve(new Response('', { status: 502 }))
  await assertRejects(() => hostnamePointsAt('podcasts.agency.com', 'ssl.getonapod.com', down))
})
