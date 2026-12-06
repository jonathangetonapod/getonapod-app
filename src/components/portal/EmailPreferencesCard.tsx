import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import { PORTAL_WEEKLY_DIGEST_AVAILABLE } from '@/lib/portalConfig'
import {
  setPortalEmailPreferences,
  setPortalNotifications,
  type PortalEmailKind,
  type PortalEmailPreferences,
} from '@/services/clientPortal'

interface EmailPreferencesCardProps {
  clientId: string | undefined
  /** The master switch, as the server last reported it. */
  enabled: boolean
  preferences: PortalEmailPreferences | undefined
  readOnly: boolean
  /** False until the overview has loaded, so nothing is saved blind. */
  ready: boolean
  digestAvailable?: boolean
}

const DEFAULTS: PortalEmailPreferences = {
  shortlist_ready: true,
  booking_confirmed: true,
  episode_published: true,
  weekly_digest: false,
}

const KINDS: Array<{ kind: PortalEmailKind; label: string; detail: string }> = [
  { kind: 'shortlist_ready', label: 'New shows to review', detail: 'When your team adds shows for you to pick from.' },
  { kind: 'booking_confirmed', label: 'Recording booked', detail: 'When a host confirms a recording with you.' },
  { kind: 'episode_published', label: 'Episode live', detail: 'When an episode you recorded is published.' },
  { kind: 'weekly_digest', label: 'Weekly summary', detail: 'One email each week with what moved, and nothing when nothing did.' },
]

/** Which emails the client gets: a master switch, then one per kind. */
export const EmailPreferencesCard = ({
  clientId,
  enabled,
  preferences,
  readOnly,
  ready,
  digestAvailable = PORTAL_WEEKLY_DIGEST_AVAILABLE,
}: EmailPreferencesCardProps) => {
  const queryClient = useQueryClient()
  // Optimistic so each switch answers at once; the refetch is the truth.
  const [masterOverride, setMasterOverride] = useState<boolean | null>(null)
  const [kindOverrides, setKindOverrides] = useState<Partial<PortalEmailPreferences>>({})
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['portal-experience', clientId] })

  const master = useMutation({
    mutationFn: (next: boolean) => setPortalNotifications(clientId!, next),
    onMutate: (next) => setMasterOverride(next),
    onSuccess: (next) => {
      toast.success(next ? 'Email updates are on.' : 'Email updates are off.')
      setMasterOverride(null)
      void refresh()
    },
    onError: (error) => {
      setMasterOverride(null)
      toast.error(error instanceof Error ? error.message : 'That setting could not be saved.')
    },
  })

  const kind = useMutation({
    mutationFn: (change: Partial<PortalEmailPreferences>) => setPortalEmailPreferences(clientId!, change),
    onMutate: (change) => setKindOverrides((current) => ({ ...current, ...change })),
    onSuccess: () => {
      toast.success('Saved.')
      setKindOverrides({})
      void refresh()
    },
    onError: (error) => {
      setKindOverrides({})
      toast.error(error instanceof Error ? error.message : 'That setting could not be saved.')
    },
  })

  const masterOn = masterOverride ?? enabled
  const current = { ...DEFAULTS, ...preferences, ...kindOverrides }
  const disabled = readOnly || !clientId || !ready
  const kinds = KINDS.filter((entry) => entry.kind !== 'weekly_digest' || digestAvailable)

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-4">
          <div>
            <CardTitle className="text-base">Email updates</CardTitle>
            <CardDescription>Choose which emails your team sends you.</CardDescription>
          </div>
          <Switch
            checked={masterOn}
            disabled={disabled || master.isPending}
            onCheckedChange={(next) => master.mutate(next)}
            aria-label="Email updates"
          />
        </div>
      </CardHeader>
      <CardContent>
        {masterOn ? (
          <ul className="divide-y rounded-lg border">
            {kinds.map((entry) => {
              const id = `email-pref-${entry.kind}`
              return (
                <li key={entry.kind} className="flex items-center justify-between gap-4 px-4 py-3">
                  <label htmlFor={id} className="min-w-0 cursor-pointer">
                    <span className="block text-sm font-medium">{entry.label}</span>
                    <span className="block text-sm text-muted-foreground">{entry.detail}</span>
                  </label>
                  <Switch
                    id={id}
                    checked={current[entry.kind]}
                    disabled={disabled || kind.isPending}
                    onCheckedChange={(next) => kind.mutate({ [entry.kind]: next })}
                  />
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">All emails are off. Turn this on to choose which ones you get.</p>
        )}
      </CardContent>
    </Card>
  )
}
