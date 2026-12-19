import { assertEquals, assertRejects } from 'https://deno.land/std@0.168.0/testing/asserts.ts'

import {
  applyWorkspaceProof,
  diagnoseHostname,
  diagnoseRecord,
  hostnamePointsAt,
  isCloudflareAddress,
  registrableRoot,
  pointsAt,
  readDnsAnswers,
  workspaceProof,
  workspaceTarget,
  workspaceTargetBase,
  workspaceTargetLabel,
} from './domainDns.ts'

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

const workspaceA = '11111111-1111-4111-8111-111111111111'
const workspaceB = '22222222-2222-4222-8222-222222222222'
const base = 'customers.getonapod.com'

Deno.test('a workspace target is stable, different per workspace, and a valid DNS label', async () => {
  const a = await workspaceTargetLabel(workspaceA)
  assertEquals(a, await workspaceTargetLabel(workspaceA))
  assertEquals(/^w[0-9a-f]{20}$/u.test(a), true)
  assertEquals(a === await workspaceTargetLabel(workspaceB), false)
  assertEquals(await workspaceTarget(workspaceA, base), `${a}.${base}`)
  assertEquals(await workspaceTarget(workspaceA, null), null)
})

Deno.test('the base is read leniently and refused when it is not a hostname', () => {
  assertEquals(workspaceTargetBase(' *.Customers.GetOnAPod.com. '), base)
  assertEquals(workspaceTargetBase('customers.getonapod.com'), base)
  assertEquals(workspaceTargetBase(''), null)
  assertEquals(workspaceTargetBase('https://customers.getonapod.com'), null)
  assertEquals(workspaceTargetBase('customers'), null)
})

Deno.test('workspaceProof asks no proof of an address on the shared target', async () => {
  const shared = { workspace_id: workspaceA, hostname: 'podcasts.agency.com', dns_record_value: 'ssl.getonapod.com' }
  const onShared = resolver({
    'podcasts.agency.com A': { Status: 0, Answer: [{ type: 5, data: 'ssl.getonapod.com.' }, { type: 1, data: '104.18.1.1' }] },
  })
  assertEquals(await workspaceProof(shared, onShared, base), 'not_required')
  assertEquals(await workspaceProof({ ...shared, dns_record_value: null }, onShared, base), 'not_required')
  // No record yet is not a contradiction either.
  assertEquals(await workspaceProof(shared, resolver({}), base), 'not_required')
})

Deno.test('workspaceProof lets a record that names another workspace contradict a shared-target address', async () => {
  const shared = { workspace_id: workspaceA, hostname: 'podcasts.agency.com', dns_record_value: 'ssl.getonapod.com' }
  const pointingAt = (target: string) => resolver({
    'podcasts.agency.com A': { Status: 0, Answer: [{ type: 5, data: `${target}.` }, { type: 1, data: '104.18.1.1' }] },
  })
  // The domain's holder has said whose it is, and it is not this workspace.
  assertEquals(await workspaceProof(shared, pointingAt(await workspaceTarget(workspaceB, base) as string), base), 'missing')
  // A hostname of the same shape under somebody else's domain says nothing.
  assertEquals(await workspaceProof(shared, pointingAt(await workspaceTarget(workspaceB, 'sites.example.net') as string), base), 'not_required')
  // Naming this workspace is no contradiction.
  assertEquals(await workspaceProof(shared, pointingAt(await workspaceTarget(workspaceA, base) as string), base), 'not_required')
  // And not being able to ask is not a pass.
  const down: typeof fetch = () => Promise.resolve(new Response('', { status: 502 }))
  assertEquals(await workspaceProof(shared, down, base), 'unknown')
})

Deno.test('workspaceProof is proven only by a record naming the workspace that holds the row', async () => {
  const targetA = await workspaceTarget(workspaceA, base) as string
  const targetB = await workspaceTarget(workspaceB, base) as string
  const row = { workspace_id: workspaceA, hostname: 'podcasts.agency.com', dns_record_value: targetA }
  const pointingAt = (target: string) => resolver({
    'podcasts.agency.com A': { Status: 0, Answer: [{ type: 5, data: `${target}.` }, { type: 1, data: '104.18.1.1' }] },
  })

  assertEquals(await workspaceProof(row, pointingAt(targetA)), 'proven')
  // Made for another workspace, left on the shared target, or not made at all.
  assertEquals(await workspaceProof(row, pointingAt(targetB)), 'missing')
  assertEquals(await workspaceProof(row, pointingAt('ssl.getonapod.com')), 'missing')
  assertEquals(await workspaceProof(row, resolver({})), 'missing')
  // Hidden behind the agency's own proxy: the alias cannot be seen, so it is not proof.
  assertEquals(
    await workspaceProof(row, resolver({ 'podcasts.agency.com A': { Status: 0, Answer: [{ type: 1, data: '104.18.1.1' }] } })),
    'missing',
  )
  // A row carrying another workspace's target proves nothing, whatever DNS says.
  assertEquals(await workspaceProof({ ...row, dns_record_value: targetB }, pointingAt(targetB)), 'missing')
})

Deno.test('workspaceProof is unknown, not missing, when the resolver cannot be asked', async () => {
  const targetA = await workspaceTarget(workspaceA, base) as string
  const down: typeof fetch = () => Promise.resolve(new Response('', { status: 502 }))
  assertEquals(
    await workspaceProof({ workspace_id: workspaceA, hostname: 'podcasts.agency.com', dns_record_value: targetA }, down),
    'unknown',
  )
})

Deno.test('applyWorkspaceProof withholds going live until the record names the workspace', () => {
  const waiting = { hostname: 'podcasts.agency.com', status: 'awaiting_dns', dns_record_value: `w0123456789abcdef0123.${base}` }
  const live = { ...waiting, status: 'active' }
  const active = { status: 'active', error: null }

  assertEquals(applyWorkspaceProof(active, 'not_required', waiting), active)
  assertEquals(applyWorkspaceProof(active, 'proven', waiting), active)
  // The provider is satisfied by any record that reaches the platform.
  assertEquals(applyWorkspaceProof(active, 'missing', waiting).status, 'awaiting_dns')
  assertEquals(applyWorkspaceProof({ status: 'provisioning', error: 'x' }, 'missing', waiting).status, 'awaiting_dns')
  // A live address whose record now names somebody else stops being theirs.
  assertEquals(applyWorkspaceProof(active, 'missing', live).status, 'awaiting_dns')
  // The provider's own bad news is kept as it is.
  const failed = { status: 'failed', error: 'The hostname was deleted' }
  assertEquals(applyWorkspaceProof(failed, 'missing', waiting), failed)
  // A resolver outage never takes a serving address down, and never lets one go live.
  assertEquals(applyWorkspaceProof(active, 'unknown', live), active)
  assertEquals(applyWorkspaceProof(active, 'unknown', waiting).status, 'provisioning')
  // A shared-target address contradicted by its record says so, and names no value to set.
  const sharedRow = { hostname: 'podcasts.agency.com', status: 'awaiting_dns', dns_record_value: 'ssl.getonapod.com' }
  assertEquals(applyWorkspaceProof(active, 'missing', sharedRow), {
    status: 'awaiting_dns',
    error: 'The DNS record for podcasts.agency.com points at a different workspace',
  })
})

Deno.test('registrableRoot finds the domain the subdomain hangs off', () => {
  assertEquals(registrableRoot('podcasts.agency.com'), 'agency.com')
  assertEquals(registrableRoot('a.b.agency.com'), 'agency.com')
  assertEquals(registrableRoot('podcasts.agency.co.uk'), 'agency.co.uk')
  assertEquals(registrableRoot('Podcasts.Agency.COM.'), 'agency.com')
})

Deno.test('isCloudflareAddress knows Cloudflare ranges from anybody else', () => {
  assertEquals(isCloudflareAddress('104.21.93.140'), true)
  assertEquals(isCloudflareAddress('172.67.210.221'), true)
  assertEquals(isCloudflareAddress('188.114.97.3'), true)
  assertEquals(isCloudflareAddress('2606:4700:3030::6815:5d8c'), true)
  assertEquals(isCloudflareAddress('23.227.38.74'), false)
  assertEquals(isCloudflareAddress('172.72.0.1'), false)
  assertEquals(isCloudflareAddress('not-an-address'), false)
})

Deno.test('diagnoseRecord names what is wrong with the record', () => {
  const expected = `w0123456789abcdef0123.${base}`
  const other = `wfedcba98765432100000.${base}`
  const ask = (reading: { aliases?: string[]; addresses?: string[] }, doubled: { aliases?: string[]; addresses?: string[] } | null = null) =>
    diagnoseRecord({
      expected,
      sharedTarget: 'ssl.getonapod.com',
      reading: { aliases: reading.aliases ?? [], addresses: reading.addresses ?? [] },
      doubledName: 'podcasts.agency.com.agency.com',
      doubled: doubled ? { aliases: doubled.aliases ?? [], addresses: doubled.addresses ?? [] } : null,
    })

  assertEquals(ask({ aliases: [expected], addresses: ['104.21.93.140'] }).finding, 'correct')
  // Through an alias of the agency's own first: still correct.
  assertEquals(ask({ aliases: ['edge.agency.com', expected] }).finding, 'correct')
  assertEquals(ask({ aliases: ['ssl.getonapod.com'] }), { finding: 'shared_target', found: 'ssl.getonapod.com', expected })
  assertEquals(ask({ aliases: [other] }), { finding: 'other_workspace', found: other, expected })
  assertEquals(ask({ aliases: ['shops.myshopify.com'] }), { finding: 'wrong_target', found: 'shops.myshopify.com', expected })
  // No alias to be seen, and the addresses are Cloudflare's: the proxy is on.
  assertEquals(ask({ addresses: ['104.21.93.140'] }), { finding: 'proxied', found: null, expected })
  assertEquals(ask({ addresses: ['23.227.38.74'] }), { finding: 'address_record', found: '23.227.38.74', expected })
  assertEquals(ask({}), { finding: 'not_found', found: null, expected })
  assertEquals(ask({}, { aliases: [expected] }), { finding: 'doubled_name', found: 'podcasts.agency.com.agency.com', expected })
  assertEquals(ask({}, {}), { finding: 'not_found', found: null, expected })
})

Deno.test('diagnoseHostname looks under the doubled name only when the right one is empty', async () => {
  const expected = `w0123456789abcdef0123.${base}`
  const asked: string[] = []
  const records: Record<string, unknown> = {
    'podcasts.agency.com.agency.com A': { Status: 0, Answer: [{ type: 5, data: `${expected}.` }] },
  }
  const spy: typeof fetch = (input) => {
    asked.push(new URL(String(input)).searchParams.get('name') ?? '')
    return resolver(records)(input)
  }
  assertEquals(await diagnoseHostname('podcasts.agency.com', expected, 'ssl.getonapod.com', spy), {
    finding: 'doubled_name', found: 'podcasts.agency.com.agency.com', expected,
  })
  assertEquals(asked.includes('podcasts.agency.com.agency.com'), true)

  asked.length = 0
  records['podcasts.agency.com A'] = { Status: 0, Answer: [{ type: 5, data: `${expected}.` }] }
  assertEquals((await diagnoseHostname('podcasts.agency.com', expected, null, spy)).finding, 'correct')
  assertEquals(asked.includes('podcasts.agency.com.agency.com'), false)
})

Deno.test('diagnoseHostname reports a resolver it could not ask, and never throws', async () => {
  const down: typeof fetch = () => Promise.reject(new Error('offline'))
  assertEquals(await diagnoseHostname('podcasts.agency.com', 'ssl.getonapod.com', null, down), {
    finding: 'unknown', found: null, expected: 'ssl.getonapod.com',
  })
})
