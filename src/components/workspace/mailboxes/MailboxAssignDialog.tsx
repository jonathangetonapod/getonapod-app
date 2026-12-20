import { useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { ClientMark } from '@/components/workspace/clients/ClientMark'
import type { MailboxAssignmentChange, MailboxAssignmentFailure } from '@/hooks/useMailboxActions'
import { cannotSend, effectiveStatus } from '@/lib/mailboxView'
import { plural } from '@/lib/plural'
import type { WorkspaceClient } from '@/services/clients'
import type { WorkspaceMailboxAccount } from '@/services/workspaceCampaigns'
import { assignmentChanges, clientOptions, type AssignMode } from './assignmentChanges'
import type { MailboxActions } from './MailboxMenus'

const MODE_LABEL: Record<AssignMode, string> = { add: 'Add', remove: 'Remove', set: 'Replace' }
const MODE_HINT: Record<AssignMode, string> = {
  add: 'Keep current clients and add the checked ones.',
  remove: 'Remove the checked clients and keep the rest.',
  set: 'Replace every assignment with the checked clients. Leave all unchecked to clear assignments.',
}

interface MailboxAssignDialogProps {
  accounts: WorkspaceMailboxAccount[]
  clients: WorkspaceClient[]
  clientsError: Error | null
  actions: MailboxActions
  /** Called with the mailboxes that saved, so the page can drop them from the selection. */
  onSaved: (emails: string[]) => void
  onClose: () => void
}

export const MailboxAssignDialog = ({ accounts, clients, clientsError, actions, onSaved, onClose }: MailboxAssignDialogProps) => {
  const bulk = accounts.length > 1
  const options = useMemo(() => clientOptions(accounts, clients), [accounts, clients])
  const [mode, setMode] = useState<AssignMode>(bulk ? 'add' : 'set')
  const [picks, setPicks] = useState<Set<string>>(
    () => new Set(bulk ? [] : (accounts[0]?.campaigns ?? []).map((link) => link.client_id)),
  )
  const [confirming, setConfirming] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failures, setFailures] = useState<MailboxAssignmentFailure[] | null>(null)

  const picked = options.filter((client) => picks.has(client.id))
  const changes = assignmentChanges(accounts, mode, picked)
  const removing = changes.filter((change) => change.remove.length > 0).length
  const leftEmpty = changes.filter((change) => {
    const account = accounts.find((item) => item.email === change.email)
    const before = new Set((account?.campaigns ?? []).map((link) => link.client_id))
    return before.size + change.add.length - change.remove.length === 0
  }).length
  const blockedCount = accounts.filter((account) => cannotSend(effectiveStatus(account))).length

  const run = async (work: MailboxAssignmentChange[]) => {
    setSaving(true)
    try {
      const result = await actions.applyAssignments(work)
      onSaved(result.saved)
      if (result.failed.length === 0) {
        toast.success(work.length === 1 ? 'Client assignments updated.' : `${plural(work.length, 'mailbox', 'mailboxes')} updated.`)
        onClose()
        return
      }
      setConfirming(false)
      setFailures(result.failed)
    } finally {
      setSaving(false)
    }
  }

  const save = () => {
    if (changes.length === 0) return
    // There is no undo: nothing on the server can restore a prior set safely,
    // so anything that takes a client off a mailbox is confirmed first.
    if (removing > 0 && !confirming) setConfirming(true)
    else void run(changes)
  }

  const title = failures ? 'Some changes were not saved' : confirming ? (mode === 'set' && bulk ? 'Replace client assignments?' : 'Remove clients?') : 'Assign clients'
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose() }}>
      <DialogContent className="mbx-dialog" data-testid="mailbox-assign">
        <div className="mbx-dhead">
          <DialogTitle asChild><h2>{title}</h2></DialogTitle>
          <DialogDescription className="sr-only">Choose which clients the selected mailboxes send for.</DialogDescription>
        </div>

        {failures ? (
          <div className="mbx-dbody">
            <p role="alert">
              {plural(failures.length, 'mailbox', 'mailboxes')} could not be fully updated. {accounts.length - failures.length > 0 ? 'The rest were saved. ' : ''}
              Nothing else was changed.
            </p>
            <div className="mbx-failures">
              {failures.map((failure) => <div key={failure.email}><b>{failure.email}</b><br />{failure.message}</div>)}
            </div>
          </div>
        ) : confirming ? (
          <div className="mbx-dbody">
            <p>
              {plural(removing, 'mailbox', 'mailboxes')} will stop sending for {removing === 1 ? 'a client it is' : 'clients they are'} on now
              {mode === 'set' && picked.length > 0 ? `, and will send only for ${picked.map((client) => client.name).join(', ')}` : ''}.
              {leftEmpty > 0 ? ` ${plural(leftEmpty, 'mailbox', 'mailboxes')} will be left without a client.` : ''}
            </p>
            <p>This cannot be undone from here. To reverse it, assign the clients again.</p>
          </div>
        ) : (
          <div className="mbx-dbody">
            {bulk ? (
              <details>
                <summary className="mbx-summarytext">{accounts.length.toLocaleString()} selected mailboxes</summary>
                <div className="mbx-selected">{accounts.map((account) => <small key={account.email}>{account.email}</small>)}</div>
              </details>
            ) : <p>{accounts[0]?.email}</p>}
            {bulk && (
              <div className="mbx-modes" role="group" aria-label="How to change assignments">
                {(Object.keys(MODE_LABEL) as AssignMode[]).map((key) => (
                  <button key={key} type="button" aria-pressed={mode === key} onClick={() => { setMode(key); setPicks(new Set()) }}>{MODE_LABEL[key]}</button>
                ))}
              </div>
            )}
            <p>{bulk ? MODE_HINT[mode] : 'Choose everyone this mailbox sends for. Uncheck all to leave it unassigned.'}</p>
            {clientsError
              ? <p role="alert">Clients could not be loaded: {clientsError.message}</p>
              : options.length === 0
                ? <p>No clients yet. Add a client first.</p>
                : (
                  <div className="mbx-choices">
                    {options.map((client) => (
                      <label key={client.id} className="mbx-clientrow">
                        <ClientMark name={client.name} />
                        <span className="mbx-crop">{client.name}</span>
                        <input
                          type="checkbox"
                          className="mbx-check"
                          checked={picks.has(client.id)}
                          onChange={(event) => setPicks((current) => {
                            const next = new Set(current)
                            if (event.target.checked) next.add(client.id)
                            else next.delete(client.id)
                            return next
                          })}
                        />
                      </label>
                    ))}
                  </div>
                )}
            <div className="mbx-summarytext" role="status">
              {changes.length
                ? `${plural(changes.length, 'mailbox', 'mailboxes')} will change.${leftEmpty ? ` ${leftEmpty.toLocaleString()} will have no client.` : ''}`
                : 'No changes selected.'}
            </div>
            {blockedCount > 0 && (
              <small>
                {blockedCount === accounts.length && !bulk ? 'This mailbox can’t send.' : `${plural(blockedCount, 'mailbox', 'mailboxes')} here can’t send.`}
                {' '}Assigning a client won’t reconnect {blockedCount === 1 ? 'it' : 'them'}.
              </small>
            )}
          </div>
        )}

        <div className="mbx-dfoot">
          {failures ? (
            <>
              <button type="button" className="mbx-btn mbx-outline" disabled={saving} onClick={onClose}>Close</button>
              <button type="button" className="mbx-btn mbx-primary" disabled={saving} onClick={() => void run(failures)}>
                {saving && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}Retry {plural(failures.length, 'failed mailbox', 'failed mailboxes')}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="mbx-btn mbx-outline" disabled={saving} onClick={() => (confirming ? setConfirming(false) : onClose())}>
                {confirming ? 'Go back' : 'Cancel'}
              </button>
              <button type="button" className="mbx-btn mbx-primary" disabled={saving || changes.length === 0} onClick={save}>
                {saving && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
                {confirming
                  ? (mode === 'set' && bulk ? 'Replace assignments' : 'Remove and save')
                  : changes.length > 1 ? `Update ${changes.length.toLocaleString()} mailboxes` : 'Save changes'}
              </button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
