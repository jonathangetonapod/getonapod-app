import { CalendarDays, Mail } from 'lucide-react'

import { guardPreviewClick, mailtoHref } from '@/components/portal/portalActions'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { safeExternalUrl } from '@/lib/externalUrl'
import type { PortalTeamContact } from '@/lib/portalConfig'

interface TeamContactCardProps {
  contact: PortalTeamContact
  clientName: string
  readOnly: boolean
}

const initials = (name: string) =>
  name.trim().split(/\s+/u).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('')

/** Who to ask, one click away. */
export const TeamContactCard = ({ contact, clientName, readOnly }: TeamContactCardProps) => {
  const firstName = contact.name.trim().split(/\s+/u)[0]
  const photo = contact.photoUrl ? safeExternalUrl(contact.photoUrl) : null
  const booking = contact.bookingUrl ? safeExternalUrl(contact.bookingUrl) : null
  return (
    <section aria-labelledby="team-heading" className="rounded-2xl border bg-card p-5 shadow-sm">
      <h2 id="team-heading" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Your team</h2>
      <div className="mt-3 flex items-center gap-3">
        <Avatar className="h-12 w-12">
          {photo && <AvatarImage src={photo} alt="" />}
          <AvatarFallback className="bg-primary/10 font-semibold text-primary">{initials(contact.name)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="truncate font-semibold">{contact.name}</p>
          {contact.role && <p className="text-sm text-muted-foreground">{contact.role}</p>}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button asChild size="sm">
          <a href={mailtoHref(contact.email, `Question from ${clientName}`)} onClick={(event) => { guardPreviewClick(readOnly, event) }}>
            <Mail className="mr-2 h-4 w-4" aria-hidden="true" />Message {firstName}
          </a>
        </Button>
        {booking && (
          <Button asChild size="sm" variant="outline">
            <a href={booking} target="_blank" rel="noreferrer" onClick={(event) => { guardPreviewClick(readOnly, event) }}>
              <CalendarDays className="mr-2 h-4 w-4" aria-hidden="true" />Book a call
            </a>
          </Button>
        )}
      </div>
    </section>
  )
}
