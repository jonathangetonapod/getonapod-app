import { beforeEach, describe, expect, it, vi } from 'vitest'

import { listAllWorkspacePeople } from './workspaceUsers'
import { supabase } from '@/lib/supabase'

vi.mock('@/lib/supabase', () => ({
  supabase: { functions: { invoke: vi.fn() } },
}))

const invoke = vi.mocked(supabase.functions.invoke)

describe('listAllWorkspacePeople', () => {
  beforeEach(() => {
    invoke.mockReset()
  })

  it('asks for list_all and returns the people as sent', async () => {
    const person = {
      membership_id: 'm1',
      workspace_id: 'w1',
      workspace_name: 'Acme',
      workspace_status: 'active',
      user_id: 'u1',
      email: 'dana@acme.co',
      full_name: 'Dana',
      role: 'member',
      status: 'active',
      invited_at: '2026-11-01T00:00:00Z',
      accepted_at: '2026-11-02T00:00:00Z',
      last_sign_in_at: '2026-12-01T00:00:00Z',
      sign_in_known: true,
    }
    invoke.mockResolvedValue({ data: { people: [person] }, error: null } as never)

    await expect(listAllWorkspacePeople()).resolves.toEqual([person])
    expect(invoke).toHaveBeenCalledWith('manage-workspace-users', { body: { action: 'list_all' } })
  })

  it('returns an empty list when the response has no people', async () => {
    invoke.mockResolvedValue({ data: {}, error: null } as never)
    await expect(listAllWorkspacePeople()).resolves.toEqual([])
  })
})
