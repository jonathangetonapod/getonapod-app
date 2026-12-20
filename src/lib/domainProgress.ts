import type { WorkspaceOwnDomain } from '@/services/workspaceOwnDomain'

/** How far the address has come: the step being worked on, and whether it has stopped. */
export function domainProgress(domain: WorkspaceOwnDomain | undefined): { step: number; failed: boolean } {
  if (!domain) return { step: 0, failed: false }
  if (domain.status === 'active') return { step: 4, failed: false }
  if (domain.status === 'provisioning') return { step: 2, failed: false }
  if (domain.status === 'failed' || domain.status === 'disabled') return { step: 2, failed: true }
  return { step: 1, failed: false }
}
