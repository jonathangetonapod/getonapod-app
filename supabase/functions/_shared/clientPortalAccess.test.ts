import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import { enableClientPortalAccess } from './clientPortalAccess.ts'

interface FakeOptions {
  row?: { id: string; email: string | null; portal_access_enabled: boolean | null } | null
  readError?: unknown
  updateError?: { code?: string } | null
  updated?: unknown[]
  tokenError?: unknown
}

// A query builder that records the filters each call applies.
function fakeAdmin(options: FakeOptions) {
  const updates: Array<{ values: unknown; filters: unknown[][] }> = []
  const tokenDeletes: unknown[][] = []
  const admin = {
    from(table: string) {
      if (table === 'client_portal_reset_tokens') {
        return {
          delete() {
            return {
              eq(...args: unknown[]) {
                tokenDeletes.push(args)
                return Promise.resolve({ error: options.tokenError ?? null })
              },
            }
          },
        }
      }
      if (table !== 'clients') throw new Error(`unexpected table ${table}`)
      const filters: unknown[][] = []
      let values: unknown = null
      const builder = {
        select() { return builder },
        update(next: unknown) { values = next; return builder },
        eq(...args: unknown[]) { filters.push(['eq', ...args]); return builder },
        not(...args: unknown[]) { filters.push(['not', ...args]); return builder },
        maybeSingle() {
          return Promise.resolve({ data: options.row ?? null, error: options.readError ?? null })
        },
        then(resolve: (value: unknown) => unknown) {
          updates.push({ values, filters })
          return Promise.resolve({
            data: options.updateError ? null : (options.updated ?? [{ id: 'c' }]),
            error: options.updateError ?? null,
          }).then(resolve)
        },
      }
      return builder
    },
  }
  return { admin, updates, tokenDeletes }
}

const WORKSPACE = '11111111-1111-4111-8111-111111111111'
const CLIENT = '22222222-2222-4222-8222-222222222222'

Deno.test('switches the portal on without touching any credential', async () => {
  const { admin, updates } = fakeAdmin({ row: { id: CLIENT, email: 'ada@example.com', portal_access_enabled: false } })
  assertEquals(await enableClientPortalAccess(admin, WORKSPACE, CLIENT), 'enabled')
  assertEquals(updates.length, 1)
  assertEquals(updates[0].values, { portal_access_enabled: true })
  // Scoped to the tenant and to the email that was read.
  assertEquals(updates[0].filters.slice(0, 3), [
    ['eq', 'id', CLIENT],
    ['eq', 'workspace_id', WORKSPACE],
    ['eq', 'email', 'ada@example.com'],
  ])
})

Deno.test('leaves an enabled portal alone', async () => {
  const { admin, updates } = fakeAdmin({ row: { id: CLIENT, email: 'ada@example.com', portal_access_enabled: true } })
  assertEquals(await enableClientPortalAccess(admin, WORKSPACE, CLIENT), 'already_enabled')
  assertEquals(updates.length, 0)
})

Deno.test('needs an email', async () => {
  const { admin, updates } = fakeAdmin({ row: { id: CLIENT, email: '  ', portal_access_enabled: null } })
  assertEquals(await enableClientPortalAccess(admin, WORKSPACE, CLIENT), 'email_required')
  assertEquals(updates.length, 0)
})

Deno.test('reports an email another enabled portal already signs in with', async () => {
  const { admin } = fakeAdmin({
    row: { id: CLIENT, email: 'ada@example.com', portal_access_enabled: false },
    updateError: { code: '23505' },
  })
  assertEquals(await enableClientPortalAccess(admin, WORKSPACE, CLIENT), 'email_in_use')
})

Deno.test('fails closed when the client is missing or the email moved underneath', async () => {
  assertEquals(await enableClientPortalAccess(fakeAdmin({ row: null }).admin, WORKSPACE, CLIENT), 'failed')
  const moved = fakeAdmin({
    row: { id: CLIENT, email: 'ada@example.com', portal_access_enabled: false },
    updated: [],
  })
  assertEquals(await enableClientPortalAccess(moved.admin, WORKSPACE, CLIENT), 'failed')
})

Deno.test('clears pending setup links before switching the portal back on', async () => {
  const { admin, updates, tokenDeletes } = fakeAdmin({ row: { id: CLIENT, email: 'new@example.com', portal_access_enabled: false } })
  assertEquals(await enableClientPortalAccess(admin, WORKSPACE, CLIENT), 'enabled')
  assertEquals(tokenDeletes, [['client_id', CLIENT]])
  assertEquals(updates.length, 1)

  const refused = fakeAdmin({ row: { id: CLIENT, email: 'new@example.com', portal_access_enabled: false }, tokenError: { code: 'XX000' } })
  assertEquals(await enableClientPortalAccess(refused.admin, WORKSPACE, CLIENT), 'failed')
  assertEquals(refused.updates.length, 0)
})
