import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Switch } from '@/components/ui/switch'
import { PROMPT_VARIABLES } from '@/lib/promptVariables'
import {
  getClientPromptRequirements,
  resetClientPromptRequirements,
  setClientPromptRequirements,
  type PromptRequirements,
} from '@/services/workspaceCampaigns'

interface ResearchRequirementSwitchesProps {
  workspaceId: string
  clientId: string
  clientName: string
  /** The stage whose requirements are offered. */
  promptId: string
  /** What the workspace requires for this stage. */
  workspaceRequired: string[]
  disabled?: boolean
}

/**
 * Turns a required show detail off or on for one client, where research runs.
 *
 * Only details the workspace or this client already requires are listed, so a
 * switch turned off stays here to be turned back on. Matching the workspace
 * again drops the client's own copy, so it follows later workspace changes.
 */
export const ResearchRequirementSwitches = ({
  workspaceId,
  clientId,
  clientName,
  promptId,
  workspaceRequired,
  disabled,
}: ResearchRequirementSwitchesProps) => {
  const queryClient = useQueryClient()
  const queryKey = ['client-prompt-requirements', workspaceId, clientId]
  const query = useQuery({
    queryKey,
    queryFn: () => getClientPromptRequirements(workspaceId, clientId),
    retry: false,
    staleTime: 60_000,
  })
  const inOrder = (ids: Set<string>) => PROMPT_VARIABLES.filter((variable) => ids.has(variable.id)).map((variable) => variable.id)
  const save = useMutation({
    mutationFn: (required: string[]) => required.join() === inOrder(new Set(workspaceRequired)).join()
      ? resetClientPromptRequirements(workspaceId, clientId, promptId)
      : setClientPromptRequirements(workspaceId, clientId, promptId, required),
    // The switch moves on the click; a refused save puts it back.
    onMutate: async (required) => {
      await queryClient.cancelQueries({ queryKey })
      const previous = queryClient.getQueryData<PromptRequirements>(queryKey)
      queryClient.setQueryData<PromptRequirements>(queryKey, { ...previous, [promptId]: required })
      return { previous }
    },
    onError: (error, _required, context) => {
      queryClient.setQueryData(queryKey, context?.previous)
      toast.error(error instanceof Error ? error.message : 'The setting could not be saved.')
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  })

  if (!query.data) return null
  const required = new Set(query.data[promptId] ?? workspaceRequired)
  const offered = new Set([...workspaceRequired, ...required])
  const fields = PROMPT_VARIABLES.filter((variable) =>
    offered.has(variable.id) && (variable.group === 'podcast' || variable.group === 'episode'))
  if (fields.length === 0) return null

  const toggle = (id: string, on: boolean) => {
    const next = new Set(required)
    if (on) next.add(id)
    else next.delete(id)
    save.mutate(inOrder(next))
  }

  return (
    <div role="group" aria-label="Required show details" className="border-t bg-background/80 px-4 py-3">
      <p className="text-xs font-semibold">Required show details for {clientName}</p>
      <p className="mt-0.5 text-[11px] leading-4 text-muted-foreground">Research stops when a show is missing one that is on.</p>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
        {fields.map((variable) => (
          <label key={variable.id} className="flex items-center gap-2 text-xs">
            <Switch
              checked={required.has(variable.id)}
              disabled={disabled || save.isPending}
              aria-label={`Require ${variable.label}`}
              onCheckedChange={(on) => toggle(variable.id, on)}
            />
            {variable.label}
          </label>
        ))}
      </div>
    </div>
  )
}
