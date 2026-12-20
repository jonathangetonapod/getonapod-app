import { useState } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { plural } from '@/lib/plural'
import type { SettingsChange } from '@/components/workspace/settings/useSettingsDraft'

interface SettingsSaveBarProps {
  changes: SettingsChange[]
  onDiscard: () => void
  onReview: () => void
}

/**
 * Stays at the foot of the page for as long as there is a draft: how many
 * settings have changed, a way to drop them, and the review that saves them.
 * Sits beside the sidebar on a desktop and across the whole foot below that.
 */
export const SettingsSaveBar = ({ changes, onDiscard, onReview }: SettingsSaveBarProps) => {
  const [confirming, setConfirming] = useState(false)
  if (changes.length === 0) return null
  return (
    <>
      <div
        role="region"
        aria-label="Unsaved changes"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background shadow-[0_-4px_18px_rgba(22,35,71,0.06)] lg:left-64"
      >
        <div className="mx-auto flex max-w-[88rem] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <p className="text-sm font-semibold" role="status">{plural(changes.length, 'unsaved change')}</p>
            <p className="hidden text-xs text-muted-foreground sm:block">Nothing changes for clients or your team until you save.</p>
          </div>
          <div className="ml-auto flex gap-2">
            <Button type="button" variant="outline" className="min-h-10" onClick={() => setConfirming(true)}>Discard</Button>
            <Button type="button" className="min-h-10" onClick={onReview}>Review changes</Button>
          </div>
        </div>
      </div>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription>
              {changes.map((change) => change.label).join(', ')} will go back to the last saved version.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction onClick={onDiscard}>Discard changes</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
