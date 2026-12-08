import { useState, type FormEvent } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { updateClientShortlistPodcast } from '@/services/clientShortlist'

interface PodcastResearchInfoFormProps {
  workspaceId: string
  clientId: string
  podcastId: string
  /** The prompt fields this show lacks. Only the podcast URL can be typed in. */
  fields: string[]
  disabled?: boolean
  onSaved: () => void
  /** Runs research without the missing fields. */
  onSkip: () => void
}

/** Accepts a pasted address with or without https://; null when it is not one. */
const toWebAddress = (value: string): string | null => {
  const trimmed = value.trim()
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`)
    return ['http:', 'https:'].includes(url.protocol) && url.hostname.includes('.') ? url.toString() : null
  } catch {
    return null
  }
}

/** Lets the operator unblock research for a show that lacks a required field. */
export const PodcastResearchInfoForm = ({ workspaceId, clientId, podcastId, fields, disabled = false, onSaved, onSkip }: PodcastResearchInfoFormProps) => {
  const [url, setUrl] = useState('')
  const [invalid, setInvalid] = useState(false)
  const [busy, setBusy] = useState(false)
  const canEnterUrl = fields.includes('podcast_url')

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || disabled) return
    const address = toWebAddress(url)
    setInvalid(!address)
    if (!address) return
    setBusy(true)
    try {
      await updateClientShortlistPodcast(workspaceId, clientId, podcastId, { podcast_url: address })
      onSaved()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The podcast URL could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="space-y-3" noValidate onSubmit={(event) => void save(event)}>
      {canEnterUrl && (
        <div className="space-y-1.5">
          <Label htmlFor="research-podcast-url" className="text-xs">Podcast URL</Label>
          <Input
            id="research-podcast-url"
            type="text"
            inputMode="url"
            value={url}
            onChange={(event) => { setUrl(event.target.value); setInvalid(false) }}
            placeholder="The show’s website, Apple Podcasts or Spotify page"
            aria-invalid={invalid}
            aria-describedby={invalid ? 'research-podcast-url-error' : undefined}
            className="bg-background"
          />
          {invalid && <p id="research-podcast-url-error" role="alert" className="text-xs text-destructive">Enter a web address, such as https://example.com.</p>}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {canEnterUrl && (
          <Button type="submit" size="sm" disabled={busy || disabled || !url.trim()}>
            {busy && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}Save and run research
          </Button>
        )}
        <Button type="button" size="sm" variant={canEnterUrl ? 'outline' : 'default'} disabled={busy || disabled} onClick={onSkip}>
          Run without it
        </Button>
      </div>
    </form>
  )
}
