import { useMutation } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { COMMON_TIME_ZONES, currentTimeIn, otherTimeZones, timeZoneLabel } from '@/lib/clientTimeZones'
import { setWorkspaceClientTimeZone } from '@/services/clients'

interface ClientTimeZoneCardProps {
  workspaceId: string
  clientId: string
  timeZone: string | null | undefined
  canManage: boolean
  onSaved: () => unknown
}

/** The time zone to schedule this client in. Saves as soon as one is chosen. */
export const ClientTimeZoneCard = ({ workspaceId, clientId, timeZone, canManage, onSaved }: ClientTimeZoneCardProps) => {
  const mutation = useMutation({
    mutationFn: async (next: string | null) => {
      await setWorkspaceClientTimeZone(workspaceId, clientId, next)
      await onSaved()
    },
    onSuccess: (_result, next) => toast.success(next ? 'Time zone saved.' : 'Time zone removed.'),
    onError: (error) => toast.error(error instanceof Error ? error.message : 'The time zone could not be saved.'),
  })
  const selected = (mutation.isPending ? mutation.variables : timeZone) || ''
  const clock = selected ? currentTimeIn(selected) : null

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-lg">Time zone</CardTitle>
        <CardDescription>The time zone this client prefers to schedule recordings in.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-3">
        {canManage ? (
          <>
            <Label htmlFor="client-time-zone" className="sr-only">Preferred time zone</Label>
            <select
              id="client-time-zone"
              className="h-10 w-full max-w-sm rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
              value={selected}
              disabled={mutation.isPending}
              onChange={(event) => mutation.mutate(event.target.value || null)}
            >
              <option value="">Not set</option>
              <optgroup label="Common">
                {COMMON_TIME_ZONES.map((zone) => <option key={zone.value} value={zone.value}>{zone.label}</option>)}
              </optgroup>
              <optgroup label="All time zones">
                {otherTimeZones(selected).map((zone) => <option key={zone.value} value={zone.value}>{zone.label}</option>)}
              </optgroup>
            </select>
          </>
        ) : <p className="text-sm">{selected ? timeZoneLabel(selected) : 'Not set'}</p>}
        {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Saving" />}
        {clock && <p className="text-sm text-muted-foreground">Now {clock}</p>}
      </CardContent>
    </Card>
  )
}
