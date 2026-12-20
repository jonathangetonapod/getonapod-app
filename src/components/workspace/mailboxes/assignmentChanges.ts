import type { MailboxAssignmentChange, MailboxClientTarget } from '@/hooks/useMailboxActions'
import type { WorkspaceClient } from '@/services/clients'
import type { WorkspaceMailboxAccount } from '@/services/workspaceCampaigns'

export type AssignMode = 'add' | 'remove' | 'set'

/** Workspace clients, then any a target is still on that the list no longer has (a deleted client). */
export function clientOptions(accounts: WorkspaceMailboxAccount[], clients: WorkspaceClient[]): MailboxClientTarget[] {
  const options = new Map<string, MailboxClientTarget>(clients.map((client) => [client.id, { id: client.id, name: client.name }]))
  for (const account of accounts) {
    for (const link of account.campaigns ?? []) {
      if (!options.has(link.client_id)) options.set(link.client_id, { id: link.client_id, name: link.client_name || 'Unknown client' })
    }
  }
  return [...options.values()]
}

/**
 * What saving would change, per mailbox, and nothing else: a mailbox whose
 * clients would end up the same is left out, and a client not named in a
 * change is never touched.
 */
export function assignmentChanges(
  accounts: WorkspaceMailboxAccount[],
  mode: AssignMode,
  picks: MailboxClientTarget[],
): MailboxAssignmentChange[] {
  const picked = new Set(picks.map((client) => client.id))
  return accounts.flatMap((account) => {
    const before = new Map<string, MailboxClientTarget>()
    for (const link of account.campaigns ?? []) {
      before.set(link.client_id, { id: link.client_id, name: link.client_name || 'Unknown client' })
    }
    const add = mode === 'remove' ? [] : picks.filter((client) => !before.has(client.id))
    const remove = mode === 'add'
      ? []
      : [...before.values()].filter((client) => (mode === 'remove' ? picked.has(client.id) : !picked.has(client.id)))
    return add.length || remove.length ? [{ email: account.email, add, remove }] : []
  })
}
