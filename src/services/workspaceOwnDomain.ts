import { supabase } from '@/lib/supabase'
import { toFunctionError } from '@/lib/functionErrors'
import type { WorkspaceDomainStatus } from '@/services/workspaceDomains'

/** A workspace's own web address, as its owner sees it. */
export interface WorkspaceOwnDomain {
  id: string
  hostname: string
  status: WorkspaceDomainStatus
  /** Client links are built from this address. Only a serving one can be. */
  is_primary: boolean
  /** The one record to create at the DNS host. */
  dns_record_type: string
  dns_record_name: string | null
  dns_record_value: string | null
  last_error: string | null
  last_checked_at: string | null
  activated_at: string | null
}

export interface WorkspaceOwnDomainView {
  /** Owners change the address; admins can only see where it has got to. */
  can_manage: boolean
  /** The address client links use until the workspace's own is serving. */
  platform_host: string
  /**
   * The DNS value that names this workspace, known before an address is added.
   * A record pointing at it proves a hostname is this workspace's, which is how
   * one somebody else has claimed is taken back. Null where it is not offered.
   */
  cname_target: string | null
  /** The address links use first, then the newest. Usually one. */
  domains: WorkspaceOwnDomain[]
}

export const workspaceOwnDomainQueryKey = (workspaceId: string) => ['workspace-own-domain', workspaceId] as const

const STATUSES: WorkspaceDomainStatus[] = ['awaiting_dns', 'provisioning', 'active', 'failed', 'disabled']

async function invoke<T>(body: Record<string, unknown>, fallback: string): Promise<T> {
  const { data, error } = await supabase.functions.invoke('workspace-own-domain', { body })
  if (error) throw await toFunctionError(error, fallback)
  return data as T
}

const text = (value: unknown): string | null => (typeof value === 'string' && value ? value : null)

function toDomain(value: unknown): WorkspaceOwnDomain | null {
  const row = (value ?? {}) as Record<string, unknown>
  const id = text(row.id)
  const hostname = text(row.hostname)
  const status = STATUSES.find((known) => known === row.status)
  if (!id || !hostname || !status) return null
  return {
    id,
    hostname,
    status,
    is_primary: row.is_primary === true,
    dns_record_type: text(row.dns_record_type) ?? 'CNAME',
    dns_record_name: text(row.dns_record_name),
    dns_record_value: text(row.dns_record_value),
    last_error: text(row.last_error),
    last_checked_at: text(row.last_checked_at),
    activated_at: text(row.activated_at),
  }
}

export async function getWorkspaceOwnDomain(workspaceId: string): Promise<WorkspaceOwnDomainView> {
  const data = await invoke<{ can_manage?: unknown; platform_host?: unknown; cname_target?: unknown; domains?: unknown }>(
    { action: 'status', workspace_id: workspaceId },
    'Your web address could not be loaded.',
  )
  return {
    can_manage: data.can_manage === true,
    platform_host: text(data.platform_host) ?? 'getonapod.com',
    cname_target: text(data.cname_target),
    domains: (Array.isArray(data.domains) ? data.domains : [])
      .map(toDomain)
      .filter((domain): domain is WorkspaceOwnDomain => domain !== null),
  }
}

export async function addWorkspaceOwnDomain(workspaceId: string, hostname: string): Promise<void> {
  await invoke(
    { action: 'add', workspace_id: workspaceId, hostname },
    'The address could not be added.',
  )
}

/** Ask the provider now whether the record resolves and the certificate has issued. */
export async function checkWorkspaceOwnDomain(workspaceId: string, domainId: string): Promise<WorkspaceDomainStatus> {
  const data = await invoke<{ status?: unknown }>(
    { action: 'check', workspace_id: workspaceId, domain_id: domainId },
    'The address could not be checked.',
  )
  return STATUSES.find((known) => known === data.status) ?? 'awaiting_dns'
}

export async function removeWorkspaceOwnDomain(workspaceId: string, domainId: string): Promise<void> {
  await invoke(
    { action: 'remove', workspace_id: workspaceId, domain_id: domainId },
    'The address could not be removed.',
  )
}
