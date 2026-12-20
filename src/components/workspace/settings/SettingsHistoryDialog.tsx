import { Loader2, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { SettingsChangeList } from '@/components/workspace/settings/SettingsChangeList'
import type { SettingsDraft } from '@/components/workspace/settings/useSettingsDraft'

interface SettingsHistoryDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  draft: SettingsDraft
  onUndo: () => void
}

const clock = (at: Date) => at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

/**
 * What has been saved from this page since it was opened, newest first, with
 * an undo for the latest. It is this visit's record and nothing more: the
 * list is not stored anywhere, and it says so.
 */
export const SettingsHistoryDialog = ({ open, onOpenChange, draft, onUndo }: SettingsHistoryDialogProps) => {
  const entries = [...draft.history].reverse()
  const hasDraft = draft.changes.length > 0
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 p-0 sm:max-w-xl">
        <DialogHeader className="border-b border-border px-6 py-4">
          <DialogTitle>Recent changes</DialogTitle>
          <DialogDescription>
            What you have saved here since opening Settings. The list clears when you leave or reload the page.
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {entries.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nothing saved yet in this visit. Save a change to compare it with the version before, or to undo it here.
            </p>
          ) : (
            <ol className="space-y-5">
              {entries.map((entry, index) => (
                <li key={entry.id} className="space-y-3 border-b border-border pb-5 last:border-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm">
                      <span className="font-semibold">{entry.isUndo ? 'Undone' : 'Saved'} at {clock(entry.at)}</span>
                      <span className="text-muted-foreground"> · {entry.changes.map((change) => change.label).join(', ')}</span>
                    </p>
                    {index === 0 && entry.undo && (
                      <Button type="button" size="sm" variant="outline" disabled={!draft.canUndo} onClick={onUndo}>
                        {draft.saving
                          ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          : <RotateCcw className="mr-2 h-3.5 w-3.5" aria-hidden="true" />}
                        Undo
                      </Button>
                    )}
                  </div>
                  {index === 0 && entry.undo && hasDraft && (
                    <p className="text-xs text-muted-foreground">Save or discard your unsaved changes before undoing.</p>
                  )}
                  {index === 0 && entry.undo && entry.changes.some((change) => change.key === 'logo') && (
                    <p className="text-xs text-muted-foreground">Undo puts the other values back. A logo is replaced by uploading the old file again.</p>
                  )}
                  <SettingsChangeList changes={entry.changes} />
                </li>
              ))}
            </ol>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
