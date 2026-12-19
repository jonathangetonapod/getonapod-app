import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  addWorkspaceOwnDomain,
  checkWorkspaceOwnDomain,
  getWorkspaceOwnDomain,
  removeWorkspaceOwnDomain,
} from './workspaceOwnDomain'
import { supabase } from '@/lib/supabase'

vi.mock('@/lib/supabase', () => ({
  supabase: { functions: { invoke: vi.fn() } },
}))

const invoke = vi.mocked(supabase.functions.invoke)
const workspaceId = '11111111-1111-4111-8111-111111111111'
const domainId = '22222222-2222-4222-8222-222222222222'

describe('workspaceOwnDomain', () => {
  beforeEach(() => vi.clearAllMocks())

  it('reads the address and keeps only the rows it understands', async () => {
    invoke.mockResolvedValue({
      data: {
        can_manage: true,
        platform_host: 'getonapod.com',
        cname_target: 'w0123456789abcdef0123.customers.getonapod.com',
        domains: [
          {
            id: domainId, hostname: 'podcasts.agency.com', status: 'awaiting_dns', is_primary: false,
            dns_record_type: 'CNAME', dns_record_name: 'podcasts', dns_record_value: 'ssl.getonapod.com',
            last_error: null, last_checked_at: null, activated_at: null, provider_domain_id: 'never surfaced',
          },
          { id: 'x', hostname: 'other.agency.com', status: 'something-new' },
        ],
      },
      error: null,
    })
    await expect(getWorkspaceOwnDomain(workspaceId)).resolves.toEqual({
      can_manage: true,
      platform_host: 'getonapod.com',
      cname_target: 'w0123456789abcdef0123.customers.getonapod.com',
      domains: [{
        id: domainId, hostname: 'podcasts.agency.com', status: 'awaiting_dns', is_primary: false,
        dns_record_type: 'CNAME', dns_record_name: 'podcasts', dns_record_value: 'ssl.getonapod.com',
        last_error: null, last_checked_at: null, activated_at: null,
      }],
    })
    expect(invoke).toHaveBeenCalledWith('workspace-own-domain', {
      body: { action: 'status', workspace_id: workspaceId },
    })
  })

  it('treats an empty answer as no address and nothing to manage', async () => {
    invoke.mockResolvedValue({ data: {}, error: null })
    await expect(getWorkspaceOwnDomain(workspaceId)).resolves.toEqual({
      can_manage: false, platform_host: 'getonapod.com', cname_target: null, domains: [],
    })
  })

  it('names the workspace on every change', async () => {
    invoke.mockResolvedValue({
      data: {
        success: true,
        status: 'awaiting_dns',
        record: { finding: 'wrong_target', found: 'shops.example.com', expected: 'w0123456789abcdef0123.customers.getonapod.com', extra: 'ignored' },
      },
      error: null,
    })
    await addWorkspaceOwnDomain(workspaceId, 'podcasts.agency.com')
    expect(invoke).toHaveBeenLastCalledWith('workspace-own-domain', {
      body: { action: 'add', workspace_id: workspaceId, hostname: 'podcasts.agency.com' },
    })
    await expect(checkWorkspaceOwnDomain(workspaceId, domainId)).resolves.toEqual({
      status: 'awaiting_dns',
      record: { finding: 'wrong_target', found: 'shops.example.com', expected: 'w0123456789abcdef0123.customers.getonapod.com' },
    })
    expect(invoke).toHaveBeenLastCalledWith('workspace-own-domain', {
      body: { action: 'check', workspace_id: workspaceId, domain_id: domainId },
    })
    await removeWorkspaceOwnDomain(workspaceId, domainId)
    expect(invoke).toHaveBeenLastCalledWith('workspace-own-domain', {
      body: { action: 'remove', workspace_id: workspaceId, domain_id: domainId },
    })
  })

  it('reads a check with no record, or one it does not understand, as nothing to show', async () => {
    invoke.mockResolvedValue({ data: { success: true, status: 'active', record: null }, error: null })
    await expect(checkWorkspaceOwnDomain(workspaceId, domainId)).resolves.toEqual({ status: 'active', record: null })
    invoke.mockResolvedValue({ data: { success: true, status: 'failed', record: { finding: 'something-new' } }, error: null })
    await expect(checkWorkspaceOwnDomain(workspaceId, domainId)).resolves.toEqual({ status: 'failed', record: null })
  })
})
