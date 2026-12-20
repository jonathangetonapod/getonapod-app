import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { SettingsChangeList } from '@/components/workspace/settings/SettingsChangeList'
import { SETTINGS_FIELD_INFO, type SettingsChangeKey } from '@/components/workspace/settings/settingsDraftFields'
import type { SettingsDraft } from '@/components/workspace/settings/useSettingsDraft'
import { darkenForWhiteText } from '@/lib/brandColor'

interface SettingsReviewDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  draft: SettingsDraft
  onSave: () => void
  /** Opens the section holding a field and puts the cursor in it. */
  onGoToField: (key: SettingsChangeKey) => void
  /** Reads the latest saved values, after somebody else changed them. */
  onReload: () => void
  reloading: boolean
}

const COLOR_KEYS = ['primary', 'accent'] as const

/**
 * The last look before anything is saved: each change as before and after,
 * who will see it, and anything that still stops it being saved.
 */
export const SettingsReviewDialog = ({ open, onOpenChange, draft, onSave, onGoToField, onReload, reloading }: SettingsReviewDialogProps) => {
  const { changes, errors, failures, saving } = draft
  const problems = (Object.keys(errors) as SettingsChangeKey[]).map((key) => ({ key, text: errors[key] ?? '' }))
  const lowContrast = COLOR_KEYS.filter((key) => (
    changes.some((change) => change.key === key) && !errors[key] && darkenForWhiteText(draft.values[key])
  ))
  const clientFacing = changes.some((change) => change.key !== 'workspaceName')

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!saving) onOpenChange(next) }}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 p-0 sm:max-w-xl">
        <DialogHeader className="border-b border-border px-6 py-4">
          <DialogTitle>Review changes</DialogTitle>
          <DialogDescription>
            {clientFacing
              ? 'Saving puts these live straight away, including on pages your clients already have open.'
              : 'Saving applies these for everyone in this workspace.'}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {failures.map((failure) => (
            <div key={failure.keys.join('-')} role="alert" className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
              <p className="font-medium">
                Not saved: {failure.keys.map((key) => SETTINGS_FIELD_INFO[key].label).join(', ')}
              </p>
              <p>{failure.message}</p>
              {failure.conflict && (
                <Button type="button" size="sm" variant="outline" disabled={reloading} onClick={onReload}>
                  <RefreshCw className={`mr-2 h-3.5 w-3.5 ${reloading ? 'animate-spin' : ''}`} aria-hidden="true" />
                  {reloading ? 'Reloading…' : 'Reload the latest version'}
                </Button>
              )}
            </div>
          ))}

          {problems.length > 0 && (
            <div role="alert" className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
              <p className="font-medium">Fix {problems.length === 1 ? 'this' : 'these'} before saving</p>
              <ul className="space-y-1.5">
                {problems.map((problem) => (
                  <li key={problem.key} className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span><span className="font-medium">{SETTINGS_FIELD_INFO[problem.key].label}:</span> {problem.text}</span>
                    <button type="button" className="font-medium text-primary underline-offset-4 hover:underline" onClick={() => onGoToField(problem.key)}>
                      Go to field
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <SettingsChangeList changes={changes} />

          {lowContrast.length > 0 && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <div className="min-w-0 space-y-1.5">
                <p>
                  White text is hard to read on the {lowContrast.map((key) => SETTINGS_FIELD_INFO[key].label.toLowerCase()).join(' and the ')}.
                  You can save it as it is, or darken it just enough.
                </p>
                {lowContrast.map((key) => {
                  const fixed = darkenForWhiteText(draft.values[key])
                  return fixed ? (
                    <button
                      key={key}
                      type="button"
                      className="mr-4 font-semibold underline underline-offset-4"
                      onClick={() => draft.setField(key, fixed)}
                    >
                      Use {fixed} for the {SETTINGS_FIELD_INFO[key].label.toLowerCase()}
                    </button>
                  ) : null
                })}
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 border-t border-border px-6 py-4">
          <Button type="button" variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>Keep editing</Button>
          <Button type="button" disabled={saving || problems.length > 0 || changes.length === 0} onClick={onSave}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
            {saving ? 'Saving…' : failures.length > 0 ? 'Try again' : 'Save changes'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
