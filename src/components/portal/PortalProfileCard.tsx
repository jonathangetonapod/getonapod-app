import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useLocation } from 'react-router-dom'

import { ProfileImageField } from '@/components/ProfileImageField'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { setPortalProfileImage } from '@/services/clientPortal'

interface PortalProfileCardProps {
  clientId: string | undefined
  photoUrl: string | null | undefined
  logoUrl: string | null | undefined
  readOnly: boolean
}

/** The client's own photo and company logo. */
export const PortalProfileCard = ({ clientId, photoUrl, logoUrl, readOnly }: PortalProfileCardProps) => {
  const queryClient = useQueryClient()
  const location = useLocation()
  const cardRef = useRef<HTMLDivElement>(null)

  // The account menu links here; the router does not scroll to a hash itself.
  // location.key too, so choosing it twice scrolls twice.
  useEffect(() => {
    if (location.hash === '#your-pictures') cardRef.current?.scrollIntoView({ block: 'center' })
  }, [location.hash, location.key])

  const shared = {
    disabled: readOnly || !clientId,
    save: (change: Parameters<typeof setPortalProfileImage>[1]) => setPortalProfileImage(clientId!, change),
    onSaved: () => queryClient.invalidateQueries({ queryKey: ['portal-experience', clientId] }),
  }

  return (
    <Card id="your-pictures" ref={cardRef}>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Your photo and logo</CardTitle>
        <CardDescription>Your team sees these too.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <ProfileImageField {...shared} kind="photo" label="Profile picture" detail="Cropped to a square." url={photoUrl} />
        <ProfileImageField {...shared} kind="logo" label="Company logo" detail="A see-through background looks best." url={logoUrl} />
      </CardContent>
    </Card>
  )
}
