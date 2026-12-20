import { useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CircleAlert, CircleCheck, ExternalLink, Loader2, Lock, UsersRound } from 'lucide-react'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { notACredentialField } from '@/lib/formAutofill'
import {
  clearWorkspaceAiKey,
  setWorkspaceAiKey,
  setWorkspaceAiProvider,
  type WorkspaceAiProvider,
} from '@/services/workspaceStaff'
import { BillingPanel } from './BillingPanel'
import { Note, ProviderTile, StatePill } from './BillingParts'
import { TestButton, TestLine } from './BillingProviders'
import { AI_PROVIDERS, aiProviderInfo, type AiConnection } from './useAiConnection'

interface AiProviderPanelProps {
  workspaceId: string
  workspaceName: string
  connection: AiConnection
  onClose: () => void
}

// Server messages come without a full stop; these sit mid-paragraph.
const message = (error: unknown, fallback: string) => {
  const text = error instanceof Error && error.message ? error.message.trim() : fallback
  return /[.!?]$/u.test(text) ? text : `${text}.`
}

/**
 * Choosing a provider here is a draft: nothing changes for the team until a
 * key is saved or "Use this provider" is pressed. A saved key is only ever
 * shown as its last four characters, which is all the server sends.
 */
export const AiProviderPanel = ({ workspaceId, workspaceName, connection, onClose }: AiProviderPanelProps) => {
  const queryClient = useQueryClient()
  const { keys, activeProvider, outcomes, testing, test, clearOutcome } = connection
  const [selected, setSelected] = useState<WorkspaceAiProvider>(activeProvider ?? 'anthropic')
  const [enteringKey, setEnteringKey] = useState(false)
  const [draft, setDraft] = useState('')
  const [keyError, setKeyError] = useState<string | null>(null)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const removeButtonRef = useRef<HTMLButtonElement>(null)

  const info = aiProviderInfo(selected)
  const status = keys?.[selected]
  const saved = status?.configured === true
  const inUse = saved && selected === activeProvider
  const activeName = activeProvider && keys?.[activeProvider]?.configured ? aiProviderInfo(activeProvider).name : null
  const workspaceLabel = workspaceName || 'this workspace'

  const refresh = () => queryClient.invalidateQueries({ predicate: (query) => query.queryKey.includes(workspaceId) })

  const saveMutation = useMutation({
    mutationFn: async () => {
      // The server checks the key with the provider before storing it, so a
      // rejected key never replaces the one already saved.
      await setWorkspaceAiKey(workspaceId, selected, draft.trim())
      // Saving the key is what makes this provider the one in use.
      if (keys?.default_provider !== selected) await setWorkspaceAiProvider(workspaceId, selected)
    },
    onMutate: () => setKeyError(null),
    onSuccess: async () => {
      setDraft('')
      setEnteringKey(false)
      clearOutcome(selected)
      await refresh()
      toast.success(`${info.name} key saved. ${info.name} is now in use.`)
    },
    onError: (error) => setKeyError(message(error, 'The API key could not be saved.')),
  })
  const useMutationProvider = useMutation({
    mutationFn: () => setWorkspaceAiProvider(workspaceId, selected),
    onSuccess: async () => { await refresh(); toast.success(`${info.name} is now in use.`) },
    onError: (error) => toast.error(message(error, 'The AI provider could not be changed.')),
  })
  const removeMutation = useMutation({
    mutationFn: () => clearWorkspaceAiKey(workspaceId, selected),
    onSuccess: async () => {
      setConfirmRemove(false)
      clearOutcome(selected)
      await refresh()
      toast.success(`${info.name} key removed.`)
    },
    onError: (error) => { setConfirmRemove(false); toast.error(message(error, 'The API key could not be removed.')) },
  })
  const busy = saveMutation.isPending || useMutationProvider.isPending || removeMutation.isPending || testing !== null

  const pick = (next: WorkspaceAiProvider) => {
    if (busy || next === selected) return
    setSelected(next)
    setDraft('')
    setKeyError(null)
  }
  const leaveKeyEntry = () => { setEnteringKey(false); setDraft(''); setKeyError(null) }

  const consoleLink = (
    <a className="bill-link" href={info.consoleUrl} target="_blank" rel="noopener noreferrer">
      Get {info.name === 'Claude' ? 'a' : 'an'} {info.name} key
      <ExternalLink width={15} height={15} strokeWidth={1.75} aria-hidden="true" />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  )

  if (enteringKey) {
    const inputId = `bill-ai-key-${selected}`
    return (
      <BillingPanel
        workspaceName={workspaceName}
        title={saved ? `Replace ${info.name} key` : `Connect ${info.name}`}
        description={`Enter ${info.name} API key for this workspace.`}
        onClose={onClose}
        footnote="The key is encrypted on save and never shown again."
        footerAction={<button type="button" className="bill-btn bill-outline" disabled={saveMutation.isPending} onClick={leaveKeyEntry}>Back</button>}
      >
        <p>
          {saved ? 'A replacement applies to the whole workspace. Revoke the old key in your provider account after the change.'
            : activeName ? `This will replace ${activeName} with ${info.name} for everyone in ${workspaceLabel}.`
            : `Everyone in ${workspaceLabel} will use ${info.name} for research, pitches and replies.`}
        </p>
        <form
          className="bill-stack"
          onSubmit={(event) => {
            event.preventDefault()
            if (!saveMutation.isPending && draft.trim()) saveMutation.mutate()
          }}
        >
          <div className="bill-field">
            <label htmlFor={inputId}>{info.name} API key</label>
            {/* A provider key, not this person's password: kept out of
                password managers so they neither fill nor save it. */}
            <input
              id={inputId}
              type="password"
              {...notACredentialField}
              spellCheck={false}
              placeholder={`${info.keyPrefix}…`}
              value={draft}
              onChange={(event) => { setDraft(event.target.value); setKeyError(null) }}
              disabled={saveMutation.isPending}
              aria-invalid={keyError ? true : undefined}
              aria-describedby={keyError ? `${inputId}-error` : undefined}
              autoFocus
            />
          </div>
          {keyError && (
            <div id={`${inputId}-error`} role="alert">
              <Note icon={CircleAlert} tone="warning">
                <b>Key not saved.</b>
                <p>{keyError}{saved || activeName ? ' Your current connection is unchanged.' : ''}</p>
              </Note>
            </div>
          )}
          <button type="submit" className="bill-btn bill-primary" disabled={saveMutation.isPending || !draft.trim()}>
            {saveMutation.isPending && <Loader2 className="bill-spin" width={15} height={15} aria-hidden="true" />}
            {saveMutation.isPending ? 'Checking key…' : inUse ? 'Save key' : `Save and use ${info.name}`}
          </button>
        </form>
        <Note icon={Lock}>The provider checks the key before it is saved. A rejected key never replaces a working one.</Note>
        {consoleLink}
      </BillingPanel>
    )
  }

  return (
    <BillingPanel
      workspaceName={workspaceName}
      title="AI provider"
      description="Choose the AI provider and manage its API key."
      onClose={onClose}
      footnote="Usage bills to your own provider account."
    >
      <div>
        <h3>Choose a provider</h3>
        <div className="bill-choices" role="group" aria-label="AI provider">
          {AI_PROVIDERS.map((item) => {
            const itemSaved = keys?.[item.id]?.configured === true
            return (
              <button key={item.id} type="button" className="bill-btn bill-option" aria-pressed={item.id === selected} disabled={busy} onClick={() => pick(item.id)}>
                <ProviderTile provider={item.id} />
                <b>{item.name}</b>
                {itemSaved && (
                  item.id === activeProvider
                    ? <StatePill label={outcomes[item.id] === 'invalid' ? 'Needs attention' : 'In use'} tone={outcomes[item.id] === 'invalid' ? 'bad' : 'ok'} />
                    : <StatePill label="Key saved" tone="muted" />
                )}
                {item.id === selected && <CircleCheck width={18} height={18} aria-hidden="true" />}
              </button>
            )
          })}
        </div>
      </div>

      {saved ? (
        <div className="bill-stack">
          <div className="bill-block">
            <div className="bill-spread">
              <b>{info.name} key</b>
              <span className="bill-key" aria-label={`Saved ${info.name} key ending in ${status?.last_four ?? 'unknown'}`}>
                {info.keyPrefix}…{status?.last_four ?? '????'}
              </span>
            </div>
            <TestLine outcome={outcomes[selected]} testing={testing === selected} />
          </div>
          {!inUse && (
            <div className="bill-stack">
              <p>{activeName ? `${activeName} is in use.` : 'No provider is in use.'} Switching to {info.name} changes AI for everyone in {workspaceLabel}.</p>
              <button type="button" className="bill-btn bill-primary" disabled={busy} onClick={() => useMutationProvider.mutate()}>
                {useMutationProvider.isPending && <Loader2 className="bill-spin" width={15} height={15} aria-hidden="true" />}
                Use {info.name} for this workspace
              </button>
            </div>
          )}
          <div className="bill-optrow">
            <TestButton testing={testing === selected} disabled={busy} onClick={() => test(selected)} />
            <button type="button" className="bill-btn bill-outline" disabled={busy} onClick={() => setEnteringKey(true)}>Replace</button>
            <button ref={removeButtonRef} type="button" className="bill-btn bill-danger" disabled={busy} onClick={() => setConfirmRemove(true)}>Remove key</button>
          </div>
        </div>
      ) : (
        <div className="bill-stack">
          <p>
            {activeName
              ? `${activeName} stays in use until you save ${info.name === 'Claude' ? 'a' : 'an'} ${info.name} key. Connecting ${info.name} then switches AI for everyone in ${workspaceLabel}.`
              : `Connect ${info.name} to enable research, pitches and AI replies for the team.`}
          </p>
          <button type="button" className="bill-btn bill-primary" disabled={busy} onClick={() => setEnteringKey(true)}>
            {activeName ? `Switch to ${info.name}` : `Connect ${info.name}`}
          </button>
        </div>
      )}

      <Note icon={UsersRound}>Everyone in this workspace shares the key. It stays when ownership changes. Replace it during a handover and revoke the old key with your provider.</Note>
      {consoleLink}

      <AlertDialog open={confirmRemove} onOpenChange={(open) => { if (!removeMutation.isPending) setConfirmRemove(open) }}>
        <AlertDialogContent
          className="bill-ask"
          // Opened without a Radix trigger, so focus is sent back by hand.
          onCloseAutoFocus={(event) => {
            if (!removeButtonRef.current) return
            event.preventDefault()
            removeButtonRef.current.focus()
          }}
        >
          <AlertDialogTitle asChild><h2>Remove the {info.name} key?</h2></AlertDialogTitle>
          <AlertDialogDescription asChild>
            <p>
              {inUse
                ? `Everyone in ${workspaceLabel} will lose AI research, pitches and replies until a key is connected.`
                : `${workspaceLabel.charAt(0).toUpperCase()}${workspaceLabel.slice(1)} will no longer be able to switch to ${info.name} without a new key.`}
              {' '}Removing it here does not revoke the key with {info.name}.
            </p>
          </AlertDialogDescription>
          <div className="bill-ask-foot">
            <AlertDialogCancel asChild><button type="button" className="bill-btn bill-outline" disabled={removeMutation.isPending}>Keep the key</button></AlertDialogCancel>
            <button type="button" className="bill-btn bill-destructive" disabled={removeMutation.isPending} onClick={() => removeMutation.mutate()}>
              {removeMutation.isPending && <Loader2 className="bill-spin" width={15} height={15} aria-hidden="true" />}
              Remove key
            </button>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </BillingPanel>
  )
}
