import { useRef } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Building2, Loader2, Trash2, Upload, UserRound } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { safeExternalUrl } from '@/lib/externalUrl'
import {
  PROFILE_IMAGE_ACCEPT,
  prepareProfileImage,
  type ProfileImageChange,
  type ProfileImageKind,
} from '@/lib/profileImage'
import { cn } from '@/lib/utils'

interface ProfileImageFieldProps {
  kind: ProfileImageKind
  label: string
  detail: string
  url: string | null | undefined
  disabled?: boolean
  save: (change: ProfileImageChange) => Promise<void>
  /** Reload whatever shows the picture. */
  onSaved: () => unknown
}

/** One picture: what is set now, and buttons to replace or remove it. */
export const ProfileImageField = ({ kind, label, detail, url, disabled, save, onSaved }: ProfileImageFieldProps) => {
  const inputRef = useRef<HTMLInputElement>(null)
  const imageUrl = safeExternalUrl(url)
  const Icon = kind === 'photo' ? UserRound : Building2

  const mutation = useMutation({
    mutationFn: async (file: File | null) => {
      await save(file ? await prepareProfileImage(file, kind) : { kind, remove: true })
      await onSaved()
    },
    onSuccess: (_result, file) => toast.success(file ? `${label} saved.` : `${label} removed.`),
    onError: (error) => toast.error(error instanceof Error ? error.message : 'That image could not be saved.'),
  })
  const busy = disabled || mutation.isPending

  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className={cn(
        'flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden border bg-muted/30',
        kind === 'photo' ? 'rounded-full' : 'rounded-lg bg-white p-1',
      )}>
        {imageUrl
          ? <img src={imageUrl} alt={label} className={cn('h-full w-full', kind === 'photo' ? 'object-cover' : 'object-contain')} />
          : <Icon className="h-6 w-6 text-muted-foreground" aria-hidden="true" />}
      </div>
      <div className="min-w-0 flex-1 basis-40">
        <p className="text-sm font-medium">{label}</p>
        <p className="text-sm text-muted-foreground">{detail}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          aria-label={`${label} file`}
          accept={PROFILE_IMAGE_ACCEPT}
          disabled={busy}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) mutation.mutate(file)
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          aria-label={`${imageUrl ? 'Replace' : 'Upload'} ${label.toLowerCase()}`}
          onClick={() => inputRef.current?.click()}
        >
          {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
          {imageUrl ? 'Replace' : 'Upload'}
        </Button>
        {imageUrl && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy}
            aria-label={`Remove ${label.toLowerCase()}`}
            onClick={() => mutation.mutate(null)}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>
    </div>
  )
}
