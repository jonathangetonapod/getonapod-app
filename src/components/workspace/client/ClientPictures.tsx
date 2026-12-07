import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, Pencil, Upload } from 'lucide-react'

import { ProfileImageField } from '@/components/ProfileImageField'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { safeExternalUrl } from '@/lib/externalUrl'
import { imageDownloadUrl, imageFileName } from '@/lib/imageDownload'
import { setWorkspaceClientImage, type WorkspaceClientProfile } from '@/services/clients'
import { getWorkspaceOnboardingDetail } from '@/services/workspaceOnboarding'

interface ClientPicturesProps {
  workspaceId: string
  client: Pick<WorkspaceClientProfile, 'id' | 'name' | 'photo_url' | 'company_logo_url'>
  initials: string
  canManage: boolean
  /** The client's latest onboarding form, when this viewer may read it. */
  onboardingId: string | null
  onChanged: () => unknown
}

interface Picture {
  key: string
  label: string
  url: string
  fileName: string
}

const HEADSHOT_PATTERN = /head\s?-?shot|photo|portrait|profile pic/i

/** The client's photo and logo in the page header: view and download for all, edit for managers. */
export const ClientPictures = ({ workspaceId, client, initials, canManage, onboardingId, onChanged }: ClientPicturesProps) => {
  const [open, setOpen] = useState(false)
  const profileUrl = safeExternalUrl(client.photo_url)
  const logoUrl = safeExternalUrl(client.company_logo_url)

  // Images sent with the onboarding form stay on it, at their original size.
  const onboardingQuery = useQuery({
    queryKey: ['client-onboarding-images', workspaceId, onboardingId],
    queryFn: async () => {
      const detail = await getWorkspaceOnboardingDetail(workspaceId, onboardingId)
      const labels = new Map(detail.definition.sections.flatMap((section) => (
        section.questions.map((question) => [question.id, question.label] as const)
      )))
      return detail.assets.flatMap((asset) => {
        const url = safeExternalUrl(asset.signed_url)
        if (!url || !asset.mime_type.startsWith('image/')) return []
        return [{ key: asset.id, label: labels.get(asset.question_id) || 'Image', url, fileName: asset.original_name }]
      })
    },
    enabled: Boolean(onboardingId),
    retry: false,
    // The links are signed for an hour.
    staleTime: 45 * 60_000,
    refetchInterval: 45 * 60_000,
  })
  const onboardingImages: Picture[] = onboardingQuery.data ?? []
  const headshot: Picture | undefined = profileUrl
    ? { key: 'photo', label: 'Profile picture', url: profileUrl, fileName: imageFileName(client.name, 'headshot', profileUrl) }
    : onboardingImages.find((image) => HEADSHOT_PATTERN.test(image.label) || HEADSHOT_PATTERN.test(image.fileName))
  const logo: Picture | null = logoUrl
    ? { key: 'logo', label: 'Company logo', url: logoUrl, fileName: imageFileName(client.name, 'logo', logoUrl) }
    : null
  const onboardingOnly = onboardingImages.filter((image) => image.key !== headshot?.key)
  const gallery = [...(headshot ? [headshot] : []), ...(logo ? [logo] : []), ...onboardingOnly]
  const canOpen = canManage || gallery.length > 0

  const shared = {
    save: (change: Parameters<typeof setWorkspaceClientImage>[2]) => setWorkspaceClientImage(workspaceId, client.id, change),
    onSaved: onChanged,
  }

  const photo = headshot ? (
    <img src={headshot.url} alt={client.name} className="h-16 w-16 rounded-2xl border object-cover sm:h-20 sm:w-20" />
  ) : (
    <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-xl font-bold text-primary sm:h-20 sm:w-20 sm:text-2xl">{initials}</div>
  )

  return (
    <div className="flex shrink-0 flex-col items-center gap-2">
      {canOpen ? (
        <button
          type="button"
          aria-label={gallery.length > 0 ? 'View photo and logo' : 'Add photo and logo'}
          className="rounded-2xl transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => setOpen(true)}
        >
          {photo}
        </button>
      ) : photo}
      {headshot && (
        <Button asChild variant="ghost" size="sm" className="h-7 px-2 text-xs">
          <a href={imageDownloadUrl(headshot.url, headshot.fileName)} download={headshot.fileName} target="_blank" rel="noreferrer" aria-label={`Download ${client.name} headshot`}>
            <Download className="mr-1 h-3.5 w-3.5" aria-hidden="true" />Download
          </a>
        </Button>
      )}
      {canManage && (
        <Button
          type="button"
          variant={headshot ? 'ghost' : 'outline'}
          size="sm"
          className="h-7 px-2 text-xs"
          aria-label={headshot ? 'Edit photo and logo' : 'Upload headshot'}
          onClick={() => setOpen(true)}
        >
          {headshot
            ? <><Pencil className="mr-1 h-3.5 w-3.5" aria-hidden="true" />Edit</>
            : <><Upload className="mr-1 h-3.5 w-3.5" aria-hidden="true" />Upload headshot</>}
        </Button>
      )}
      {logoUrl && <img src={logoUrl} alt={`${client.name} company logo`} className="h-8 max-w-20 object-contain" />}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Photo and logo</DialogTitle>
            <DialogDescription>
              {canManage
                ? `${client.name} sees the profile picture and logo in their portal and can change them there.`
                : `Pictures of ${client.name}, ready to send to hosts.`}
            </DialogDescription>
          </DialogHeader>
          {gallery.length > 0 && (
            <ul className="grid gap-4 sm:grid-cols-2">
              {gallery.map((image) => (
                <li key={image.key} className={image === headshot ? 'sm:col-span-2' : undefined}>
                  <img src={image.url} alt={`${client.name}: ${image.label}`} className={`w-full rounded-xl border bg-muted/30 object-contain ${image === headshot ? 'max-h-80' : 'h-40'}`} />
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{image.label}</p>
                      {onboardingImages.includes(image) && <p className="text-xs text-muted-foreground">From onboarding</p>}
                    </div>
                    <Button asChild variant="outline" size="sm" className="shrink-0">
                      <a href={imageDownloadUrl(image.url, image.fileName)} download={image.fileName} target="_blank" rel="noreferrer" aria-label={`Download ${image.label.toLowerCase()} file ${image.fileName}`}>
                        <Download className="mr-2 h-4 w-4" aria-hidden="true" />Download
                      </a>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {onboardingQuery.isError && <p className="text-sm text-muted-foreground">Pictures from the onboarding form could not be loaded.</p>}
          {canManage && (
            <div className={gallery.length > 0 ? 'space-y-5 border-t pt-5' : 'space-y-5'}>
              <ProfileImageField {...shared} kind="photo" label="Profile picture" detail="Cropped to a square." url={client.photo_url} />
              <ProfileImageField {...shared} kind="logo" label="Company logo" detail="A see-through background looks best." url={client.company_logo_url} />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
