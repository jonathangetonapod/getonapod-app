import { useState } from 'react'
import { Pencil } from 'lucide-react'

import { ProfileImageField } from '@/components/ProfileImageField'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { safeExternalUrl } from '@/lib/externalUrl'
import { setWorkspaceClientImage, type WorkspaceClientProfile } from '@/services/clients'

interface ClientPicturesProps {
  workspaceId: string
  client: Pick<WorkspaceClientProfile, 'id' | 'name' | 'photo_url' | 'company_logo_url'>
  initials: string
  canManage: boolean
  onChanged: () => unknown
}

/** The client's photo and company logo in the page header, editable by managers. */
export const ClientPictures = ({ workspaceId, client, initials, canManage, onChanged }: ClientPicturesProps) => {
  const [open, setOpen] = useState(false)
  const photoUrl = safeExternalUrl(client.photo_url)
  const logoUrl = safeExternalUrl(client.company_logo_url)
  const shared = {
    save: (change: Parameters<typeof setWorkspaceClientImage>[2]) => setWorkspaceClientImage(workspaceId, client.id, change),
    onSaved: onChanged,
  }

  const photo = photoUrl ? (
    <img src={photoUrl} alt={client.name} className="h-16 w-16 rounded-2xl border object-cover sm:h-20 sm:w-20" />
  ) : (
    <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-xl font-bold text-primary sm:h-20 sm:w-20 sm:text-2xl">{initials}</div>
  )

  return (
    <div className="flex shrink-0 flex-col items-center gap-2">
      {canManage ? (
        <button
          type="button"
          aria-label="Edit photo and logo"
          className="relative rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => setOpen(true)}
        >
          {photo}
          <span className="absolute -bottom-1 -right-1 rounded-full border bg-background p-1 shadow-sm">
            <Pencil className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
          </span>
        </button>
      ) : photo}
      {logoUrl && <img src={logoUrl} alt={`${client.name} company logo`} className="h-8 max-w-20 object-contain" />}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Photo and logo</DialogTitle>
            <DialogDescription>{client.name} sees these in their portal and can change them there.</DialogDescription>
          </DialogHeader>
          <div className="space-y-5">
            <ProfileImageField {...shared} kind="photo" label="Profile picture" detail="Cropped to a square." url={client.photo_url} />
            <ProfileImageField {...shared} kind="logo" label="Company logo" detail="A see-through background looks best." url={client.company_logo_url} />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
