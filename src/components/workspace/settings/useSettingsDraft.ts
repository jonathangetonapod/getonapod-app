import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  isSettingsConflict,
  normalizeSettingsField,
  savedSettingsValues,
  SETTINGS_FIELD_INFO,
  SETTINGS_FIELD_KEYS,
  validateSettingsField,
  type SettingsChangeKey,
  type SettingsFieldKey,
  type SettingsValues,
} from '@/components/workspace/settings/settingsDraftFields'
import type { SettingsSectionId } from '@/components/workspace/settings/settingsSections'
import { WORKSPACE_LOGO_MAX_BYTES, WORKSPACE_LOGO_MIME_TYPES } from '@/lib/workspaceLogo'
import {
  removeWorkspaceLogo,
  updateWorkspaceBookingLink,
  updateWorkspaceClientBranding,
  updateWorkspaceLogo,
  updateWorkspaceName,
  type WorkspaceStaffView,
} from '@/services/workspaceStaff'

export type LogoDraft =
  | { kind: 'keep' }
  | { kind: 'replace'; file: File; previewUrl: string }
  | { kind: 'remove' }

export interface SettingsChange {
  key: SettingsChangeKey
  label: string
  section: SettingsSectionId
  audience: string
  kind: 'text' | 'color' | 'logo'
  /** For text and colours, the value; for the logo, its address or null. */
  before: string | null
  after: string | null
  emptyLabel: string
}

export interface SettingsSaveFailure {
  keys: SettingsChangeKey[]
  message: string
  /** Somebody saved a newer version; reloading shows it. */
  conflict: boolean
}

export interface SettingsHistoryEntry {
  id: number
  at: Date
  changes: SettingsChange[]
  /** The values to put back, when the entry can be undone at all. */
  undo: Partial<SettingsValues> | null
  /** Set on the entry an undo creates, so it reads as one. */
  isUndo: boolean
}

interface UseSettingsDraftOptions {
  workspaceId: string
  workspace: WorkspaceStaffView['workspace'] | undefined
  /** The saved logo's address, or null when there is none. */
  logoUrl: string | null
  canManageName: boolean
  canManageClientBrand: boolean
  canManageLogo: boolean
  /** Reload the settings data. Resolves once the new data is in. */
  refresh: () => Promise<void>
  /** Reload the shell too, which draws the workspace name and logo. */
  refreshShell: () => Promise<void>
}

const BRAND_KEYS: SettingsFieldKey[] = ['agencyName', 'primary', 'accent', 'replyTo']
const HISTORY_LIMIT = 20
const message = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback)
const newer = (candidate: string | null | undefined, current: string) => (
  candidate && Date.parse(candidate) > Date.parse(current || '0') ? candidate : current
)

/**
 * The settings that wait for a review: the workspace name, the client-facing
 * brand, the reply address and the booking link.
 *
 * Nothing is written while typing. Edits are held here, above the sections,
 * so they survive moving between sections, and are sent only when the review
 * is confirmed. The server keeps these in three records and a file, so a save
 * is up to four requests; each reports for itself, and whatever fails stays
 * in the draft to try again. The brand and the name are sent with the
 * timestamp they were read at, so a stale tab is refused instead of
 * overwriting a newer save.
 *
 * The draft lives in memory only. It is never written to browser storage and
 * is dropped when the workspace on screen changes.
 */
export function useSettingsDraft({
  workspaceId, workspace, logoUrl, canManageName, canManageClientBrand, canManageLogo, refresh, refreshShell,
}: UseSettingsDraftOptions) {
  const [edits, setEdits] = useState<Partial<SettingsValues>>({})
  const [logo, setLogoState] = useState<LogoDraft>({ kind: 'keep' })
  const [logoError, setLogoError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [failures, setFailures] = useState<SettingsSaveFailure[]>([])
  const [history, setHistory] = useState<SettingsHistoryEntry[]>([])
  const historyId = useRef(0)

  const saved = useMemo(() => savedSettingsValues(workspace), [workspace])
  const values = useMemo(() => ({ ...saved, ...edits }), [saved, edits])

  // The newest timestamp seen for each versioned record: a second save can
  // start before the refetch after the first one lands.
  const brandAt = useRef('')
  const nameAt = useRef('')
  brandAt.current = newer(workspace?.client_brand_updated_at, brandAt.current)
  nameAt.current = newer(workspace?.updated_at, nameAt.current)

  const releaseLogo = (draft: LogoDraft) => {
    if (draft.kind === 'replace') URL.revokeObjectURL?.(draft.previewUrl)
  }
  const logoRef = useRef(logo)
  logoRef.current = logo
  useEffect(() => () => releaseLogo(logoRef.current), [])

  // A draft belongs to the workspace it was typed for, and to nobody else's.
  const draftWorkspace = useRef(workspaceId)
  useEffect(() => {
    if (draftWorkspace.current === workspaceId) return
    draftWorkspace.current = workspaceId
    releaseLogo(logoRef.current)
    brandAt.current = ''
    nameAt.current = ''
    setEdits({})
    setLogoState({ kind: 'keep' })
    setLogoError(null)
    setFailures([])
    setHistory([])
  }, [workspaceId])

  const setField = useCallback((key: SettingsFieldKey, value: string) => {
    setEdits((current) => ({ ...current, [key]: value }))
  }, [])

  const chooseLogo = useCallback((file: File) => {
    if (!WORKSPACE_LOGO_MIME_TYPES.includes(file.type as typeof WORKSPACE_LOGO_MIME_TYPES[number])) {
      setLogoError('Choose a PNG, JPEG or WebP image.')
      return
    }
    if (file.size === 0 || file.size > WORKSPACE_LOGO_MAX_BYTES) {
      setLogoError('That image is larger than 2 MB. Choose a smaller one.')
      return
    }
    setLogoError(null)
    setLogoState((current) => {
      releaseLogo(current)
      return { kind: 'replace', file, previewUrl: URL.createObjectURL(file) }
    })
  }, [])

  const removeLogo = useCallback(() => {
    setLogoError(null)
    setLogoState((current) => {
      releaseLogo(current)
      return logoUrl ? { kind: 'remove' } : { kind: 'keep' }
    })
  }, [logoUrl])

  const dirtyFields = SETTINGS_FIELD_KEYS.filter((key) => (
    normalizeSettingsField[key](values[key]) !== normalizeSettingsField[key](saved[key])
  ))
  const shownLogoUrl = logo.kind === 'replace' ? logo.previewUrl : logo.kind === 'remove' ? null : logoUrl

  const changes: SettingsChange[] = [
    ...dirtyFields.map((key): SettingsChange => ({
      key,
      ...SETTINGS_FIELD_INFO[key],
      before: normalizeSettingsField[key](saved[key]),
      after: normalizeSettingsField[key](values[key]),
    })),
    ...(logo.kind === 'keep' ? [] : [{ key: 'logo' as const, ...SETTINGS_FIELD_INFO.logo, before: logoUrl, after: shownLogoUrl }]),
  ]
  // In the order the menu lists their sections, which is the order they are read in.
  const order: SettingsChangeKey[] = ['workspaceName', 'agencyName', 'logo', 'primary', 'accent', 'replyTo', 'bookingLink']
  changes.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))

  const errors: Partial<Record<SettingsChangeKey, string>> = {}
  for (const key of dirtyFields) {
    const problem = validateSettingsField[key](normalizeSettingsField[key](values[key]))
    if (problem) errors[key] = problem
  }
  if (logoError) errors.logo = logoError

  const discard = useCallback(() => {
    releaseLogo(logoRef.current)
    setEdits({})
    setLogoState({ kind: 'keep' })
    setLogoError(null)
    setFailures([])
  }, [])

  /** Sends one set of values. Returns what was saved and what was refused. */
  const commit = async (target: Partial<SettingsValues>, logoDraft: LogoDraft) => {
    const done: SettingsChangeKey[] = []
    const failed: SettingsSaveFailure[] = []
    const attempt = async (keys: SettingsChangeKey[], run: () => Promise<void>, fallback: string) => {
      try {
        await run()
        done.push(...keys)
      } catch (error) {
        const conflict = isSettingsConflict(error)
        failed.push({
          keys,
          conflict,
          message: conflict
            ? 'These were changed somewhere else while you were editing. Reload the latest version, check your changes against it, then save again.'
            : message(error, fallback),
        })
      }
    }
    const targetKeys = Object.keys(target) as SettingsFieldKey[]
    const brandKeys = targetKeys.filter((key) => BRAND_KEYS.includes(key))

    if (brandKeys.length > 0) {
      await attempt(brandKeys, async () => {
        if (!canManageClientBrand || !brandAt.current) throw new Error('Client-facing branding controls are not available yet.')
        const result = await updateWorkspaceClientBranding(workspaceId, {
          client_brand_name: target.agencyName ?? saved.agencyName,
          client_brand_primary_color: target.primary ?? saved.primary,
          client_brand_accent_color: target.accent ?? saved.accent,
          ...(target.replyTo === undefined ? {} : { client_contact_email: target.replyTo }),
          expected_brand_updated_at: brandAt.current,
        })
        brandAt.current = result.client_brand_updated_at
      }, 'The client-facing brand could not be saved.')
    }
    if (target.bookingLink !== undefined) {
      await attempt(['bookingLink'], async () => {
        if (!canManageClientBrand) throw new Error('The booking link is not available for your role.')
        await updateWorkspaceBookingLink(workspaceId, target.bookingLink || null)
      }, 'The booking link could not be saved.')
    }
    if (target.workspaceName !== undefined) {
      await attempt(['workspaceName'], async () => {
        if (!canManageName || !nameAt.current) throw new Error('Workspace name controls are not available yet.')
        const result = await updateWorkspaceName(workspaceId, { name: target.workspaceName, expected_updated_at: nameAt.current })
        nameAt.current = result.updated_at
      }, 'The workspace name could not be saved.')
    }
    if (logoDraft.kind !== 'keep') {
      await attempt(['logo'], async () => {
        if (!canManageLogo) throw new Error('You do not have permission to update workspace branding.')
        if (logoDraft.kind === 'replace') await updateWorkspaceLogo(workspaceId, logoDraft.file, workspace?.logo_path ?? null)
        else if (workspace?.logo_path) await removeWorkspaceLogo(workspaceId, workspace.logo_path)
      }, logoDraft.kind === 'replace' ? 'The logo could not be uploaded.' : 'The logo could not be removed.')
    }

    // The sidebar draws the name and the logo, so those re-read the account.
    if (done.includes('workspaceName') || done.includes('logo')) await refreshShell()
    else if (done.length > 0) await refresh()
    return { done, failed }
  }

  const record = (saveChanges: SettingsChange[], isUndo: boolean) => {
    const undo: Partial<SettingsValues> = {}
    for (const change of saveChanges) {
      if (change.key !== 'logo') undo[change.key] = change.before ?? ''
    }
    historyId.current += 1
    const entry: SettingsHistoryEntry = {
      id: historyId.current,
      at: new Date(),
      // The draft's picture is released once it is saved, so the record keeps
      // what happened to the logo in words.
      changes: saveChanges.map((change) => (change.key === 'logo'
        ? { ...change, before: null, after: null, emptyLabel: change.after ? 'Logo replaced' : 'Logo removed' }
        : change)),
      undo: !isUndo && Object.keys(undo).length > 0 ? undo : null,
      isUndo,
    }
    setHistory((current) => [...current, entry].slice(-HISTORY_LIMIT))
  }

  /** Saves the draft. Whatever fails stays in the draft. */
  const save = async () => {
    if (saving) return { done: [] as SettingsChangeKey[], failed: [] as SettingsSaveFailure[] }
    setSaving(true)
    setFailures([])
    const target: Partial<SettingsValues> = {}
    for (const key of dirtyFields) target[key] = normalizeSettingsField[key](values[key])
    const pending = changes
    try {
      const { done, failed } = await commit(target, logo)
      setEdits((current) => {
        const next = { ...current }
        for (const key of done) if (key !== 'logo') delete next[key]
        return next
      })
      if (done.includes('logo')) {
        releaseLogo(logo)
        setLogoState({ kind: 'keep' })
      }
      setFailures(failed)
      const savedChanges = pending.filter((change) => done.includes(change.key))
      if (savedChanges.length > 0) record(savedChanges, false)
      return { done, failed }
    } finally {
      setSaving(false)
    }
  }

  const lastEntry = history[history.length - 1]
  const canUndo = Boolean(lastEntry?.undo) && changes.length === 0 && !saving

  /** Puts back what the last save changed, if nobody has saved over it since. */
  const undoLast = async () => {
    if (!lastEntry?.undo || changes.length > 0 || saving) return { done: [] as SettingsChangeKey[], failed: [] as SettingsSaveFailure[] }
    setSaving(true)
    try {
      const { done, failed } = await commit(lastEntry.undo, { kind: 'keep' })
      if (done.length > 0) {
        setHistory((current) => current.filter((entry) => entry.id !== lastEntry.id))
        record(lastEntry.changes
          .filter((change) => done.includes(change.key))
          .map((change) => ({ ...change, before: change.after, after: change.before })), true)
      }
      return { done, failed }
    } finally {
      setSaving(false)
    }
  }

  const unsavedSections = [...new Set(changes.map((change) => change.section))]

  return {
    values, saved, setField,
    logo, shownLogoUrl, chooseLogo, removeLogo,
    changes, errors, unsavedSections,
    discard, save, saving, failures, clearFailures: () => setFailures([]),
    history, undoLast, canUndo,
  }
}

export type SettingsDraft = ReturnType<typeof useSettingsDraft>
