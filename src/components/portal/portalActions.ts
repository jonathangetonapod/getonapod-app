import type { MouseEvent } from 'react'
import { toast } from 'sonner'

export const PREVIEW_ACTION_MESSAGE = 'This is a preview, so actions are turned off.'

/** Stops a link or button in preview mode and says why nothing happened. */
export function guardPreviewClick(readOnly: boolean, event: MouseEvent): boolean {
  if (!readOnly) return false
  event.preventDefault()
  toast.info(PREVIEW_ACTION_MESSAGE)
  return true
}

export function mailtoHref(email: string, subject: string): string {
  return `mailto:${email}?subject=${encodeURIComponent(subject)}`
}
