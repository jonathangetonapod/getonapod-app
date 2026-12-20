import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { AiStepTestStatus } from '@/components/workspace/AiStepTestStatus'
import { ModelOptions } from '@/components/workspace/ModelOptions'
import { useAiStepTests } from '@/components/workspace/useAiStepTests'
import { notifySaved } from '@/components/workspace/settings/savedToast'
import { defaultAiProvider, groupModels, modelLabel, SHIPPED_DEFAULT_MODEL, workspaceAiKeysQueryKey } from '@/lib/aiModelGroups'
import { AI_MODEL_STEP_GROUPS, AI_MODEL_STEPS, aiModelFieldId, type AiModelStep, type AiModelTarget } from '@/lib/aiModelSteps'
import { cn } from '@/lib/utils'
import {
  getWorkspaceAiModels,
  getWorkspacePromptModels,
  getWorkspaceResearchPromptOverrides,
  setWorkspaceAiModel,
  setWorkspacePromptModel,
  type PromptModelOption,
  type ResearchPromptOverrides,
  type WorkspaceAiModels,
} from '@/services/workspaceCampaigns'
import { getWorkspaceAiKeys } from '@/services/workspaceStaff'

const TOTAL_STEPS = AI_MODEL_STEPS.length
const ALL_STEP_IDS = AI_MODEL_STEPS.map((step) => step.id)

type Target = AiModelTarget

interface ModelSelectProps {
  id: string
  value: string | null
  emptyLabel: string
  models: PromptModelOption[]
  custom?: boolean
  disabled: boolean
  onChange: (model: string | null) => void
}

const ModelSelect = ({ id, value, emptyLabel, models, custom, disabled, onChange }: ModelSelectProps) => {
  const grouped = models.some((model) => model.group)
  const { latest, older } = groupModels(models)
  return (
    <select
      id={id}
      className={cn(
        'h-11 w-full rounded-md border bg-background px-3 text-sm disabled:cursor-not-allowed disabled:opacity-60 sm:w-72',
        custom && 'border-2 border-primary',
      )}
      value={value ?? ''}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value === '' ? null : event.target.value)}
    >
      <option value="">{emptyLabel}</option>
      {/* A saved model the current key no longer lists is shown, not silently blanked. */}
      {value && !models.some((model) => model.id === value) && <option value={value}>{value} (not available with the current key)</option>}
      {/* An OpenRouter key reaches many vendors, so its list comes grouped
          by vendor instead of by release. */}
      {grouped && <ModelOptions models={models} />}
      {!grouped && latest.length > 0 && (
        <optgroup label="Latest">
          {latest.map((model) => <option key={model.id} value={model.id}>{model.label}</option>)}
        </optgroup>
      )}
      {!grouped && older.length > 0 && (
        <optgroup label="Older">
          {older.map((model) => <option key={model.id} value={model.id}>{model.label}</option>)}
        </optgroup>
      )}
    </select>
  )
}

interface WorkspaceAiModelsCardProps {
  workspaceId: string
  /** A step to show on arrival: its group opens. Search and links pass it. */
  openStepId?: string | null
  /** Open every group from the start. They start closed otherwise. */
  expanded?: boolean
}

export const WorkspaceAiModelsCard = ({ workspaceId, openStepId = null, expanded = false }: WorkspaceAiModelsCardProps) => {
  const queryClient = useQueryClient()
  const [confirmReset, setConfirmReset] = useState(false)
  const [confirmTestAll, setConfirmTestAll] = useState(false)
  const [openGroups, setOpenGroups] = useState<string[]>(() => (expanded ? AI_MODEL_STEP_GROUPS.map((group) => group.id) : []))
  const openGroup = (id: string) => setOpenGroups((current) => (current.includes(id) ? current : [...current, id]))
  useEffect(() => {
    const group = openStepId && AI_MODEL_STEP_GROUPS.find((candidate) => candidate.steps.some((step) => step.id === openStepId))
    if (group) openGroup(group.id)
  }, [openStepId])
  const stepTests = useAiStepTests(workspaceId)
  const settingsKey = ['workspace-ai-models', workspaceId]
  const stagesKey = ['workspace-research-prompts', workspaceId]
  const modelsQuery = useQuery({
    queryKey: ['workspace-prompt-models', workspaceId],
    queryFn: () => getWorkspacePromptModels(workspaceId),
    retry: false,
    staleTime: 10 * 60_000,
  })
  const settingsQuery = useQuery({ queryKey: settingsKey, queryFn: () => getWorkspaceAiModels(workspaceId), retry: false })
  const stagesQuery = useQuery({ queryKey: stagesKey, queryFn: () => getWorkspaceResearchPromptOverrides(workspaceId), retry: false })
  const keysQuery = useQuery({ queryKey: workspaceAiKeysQueryKey(workspaceId), queryFn: () => getWorkspaceAiKeys(workspaceId), retry: false })

  /*
   * Written into the cache before the request, so every "Use default (…)"
   * label and Custom pill moves the moment a choice is made. A failed save
   * puts the last server answer back.
   */
  const applyLocally = (target: Target, model: string | null) => {
    if (target.kind === 'step') {
      queryClient.setQueryData<WorkspaceAiModels>(settingsKey, (current) => (current ? { ...current, [target.id]: model } : current))
    } else {
      queryClient.setQueryData<ResearchPromptOverrides>(stagesKey, (current) => ({
        ...current,
        [target.id]: { content: null, updated_at: null, ...current?.[target.id], model },
      }))
    }
  }
  const save = (target: Target, model: string | null) => (target.kind === 'step'
    ? setWorkspaceAiModel(workspaceId, target.id, model)
    : setWorkspacePromptModel(workspaceId, target.id, model))
  const resync = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: settingsKey }),
    queryClient.invalidateQueries({ queryKey: stagesKey }),
  ])
  const onError = (error: unknown) => {
    void resync()
    toast.error(error instanceof Error ? error.message : 'The model could not be saved.')
  }

  const choiceMutation = useMutation({
    mutationFn: ({ target, model }: { target: Target; model: string | null }) => save(target, model),
    onMutate: ({ target, model }) => {
      // A result describes the model the step ran on; the default reaches every
      // step left on it, so changing the default clears them all.
      stepTests.clear(target.id === 'default' ? undefined : [target.id])
      applyLocally(target, model)
    },
    onSuccess: () => { void resync(); notifySaved() },
    onError,
  })

  const settings = settingsQuery.data
  const stepModel = (step: AiModelStep): string | null => (step.target.kind === 'stage'
    ? stagesQuery.data?.[step.target.id]?.model ?? null
    : settings?.[step.target.id] ?? null)
  const customTargets: Target[] = AI_MODEL_STEPS.filter((step) => stepModel(step)).map((step) => step.target)
  const customCount = customTargets.length

  const resetMutation = useMutation({
    mutationFn: async (targets: Target[]) => {
      for (const target of targets) await save(target, null)
    },
    onMutate: (targets) => {
      stepTests.clear(targets.map((target) => target.id))
      targets.forEach((target) => applyLocally(target, null))
    },
    onSuccess: () => { void resync(); notifySaved() },
    onError,
  })

  const loading = modelsQuery.isLoading || settingsQuery.isLoading || stagesQuery.isLoading
  const failed = modelsQuery.isError || settingsQuery.isError || stagesQuery.isError
  const busy = loading || failed || resetMutation.isPending
  const models = modelsQuery.data ?? []
  const provider = defaultAiProvider(keysQuery.data) ?? 'anthropic'
  const shippedName = modelLabel(models, SHIPPED_DEFAULT_MODEL[provider])
  const defaultName = settings?.default ? modelLabel(models, settings.default) : shippedName
  const useDefaultLabel = `Use default (${defaultName})`

  // A failed test is the reason to look inside a group, so it opens.
  const failedGroupIds = AI_MODEL_STEP_GROUPS
    .filter((group) => group.steps.some((step) => {
      const test = stepTests.tests[step.id]
      return test?.status === 'error' || (test?.status === 'done' && !test.result?.ok)
    }))
    .map((group) => group.id)
    .join(',')
  useEffect(() => {
    if (failedGroupIds) failedGroupIds.split(',').forEach(openGroup)
  }, [failedGroupIds])

  const row = ({ id: key, label, description, target }: AiModelStep, value: string | null) => (
    <div key={key} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
      <div className="min-w-0 flex-1 basis-64">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={aiModelFieldId(key)} className="text-sm font-medium">{label}</label>
          {value && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">Custom</span>}
        </div>
        <p className="text-xs text-muted-foreground">{description}</p>
        <AiStepTestStatus test={stepTests.tests[key]} />
      </div>
      <div className="flex w-full items-center gap-2 sm:w-auto">
      <ModelSelect
        id={aiModelFieldId(key)}
        value={value}
        emptyLabel={useDefaultLabel}
        models={models}
        custom={Boolean(value)}
        disabled={busy}
        onChange={(model) => choiceMutation.mutate({ target, model })}
      />
        <Button
          type="button"
          variant="outline"
          className="min-h-11 shrink-0"
          disabled={busy || stepTests.tests[key]?.status === 'running'}
          aria-label={`Test ${label} on its model`}
          onClick={() => void stepTests.runOne(key)}
        >
          Test
        </Button>
      </div>
    </div>
  )

  return (
    <Card className="min-w-0 border-border/70 shadow-sm">
      <CardContent className="space-y-5 p-5 sm:p-6">
        <div>
          <h3 className="font-semibold">Models</h3>
          <p className="mt-1 text-sm text-muted-foreground">Pick a default model, then change any step you want. Bigger models write better and cost more.</p>
        </div>
        {loading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Loading models…</p>
        ) : failed ? (
          <div className="space-y-3 rounded-lg border border-destructive/20 bg-destructive/5 p-4" role="alert">
            <p className="text-sm">We couldn't read the models for this workspace. Save a Claude, OpenAI or OpenRouter key above, then try again. Nothing has been changed.</p>
            <Button variant="outline" className="min-h-11" onClick={() => { void modelsQuery.refetch(); void settingsQuery.refetch(); void stagesQuery.refetch() }}>Try again</Button>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-lg border border-primary/20 bg-primary/5 p-4">
              <div className="min-w-0 flex-1 basis-64">
                <label htmlFor="ai-model-default" className="text-sm font-semibold">Default model</label>
                <p className="text-xs text-muted-foreground">Every step set to "Use default" runs on this.</p>
              </div>
              <ModelSelect
                id="ai-model-default"
                value={settings?.default ?? null}
                emptyLabel={`Recommended (${shippedName})`}
                models={models}
                disabled={busy}
                onChange={(model) => choiceMutation.mutate({ target: { kind: 'step', id: 'default' }, model })}
              />
            </div>

            <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground" aria-live="polite">
                {customCount === 0
                  ? `All ${TOTAL_STEPS} steps use the default model`
                  : `${customCount} of ${TOTAL_STEPS} steps use a custom model`}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" className="min-h-11" disabled={busy || stepTests.running} onClick={() => setConfirmTestAll(true)}>
                  {stepTests.running ? 'Testing…' : `Test all ${TOTAL_STEPS} steps`}
                </Button>
                {customCount > 0 && (
                  <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => setConfirmReset(true)}>
                    Reset all to default
                  </Button>
                )}
              </div>
            </div>

            <div className="space-y-3">
              {AI_MODEL_STEP_GROUPS.map((group) => {
                const open = openGroups.includes(group.id)
                const custom = group.steps.filter((step) => stepModel(step)).length
                const inherited = group.steps.length - custom
                const tested = group.steps.map((step) => stepTests.tests[step.id]).filter(Boolean)
                const failing = tested.filter((test) => test.status === 'error' || (test.status === 'done' && !test.result?.ok)).length
                const passing = tested.filter((test) => test.status === 'done' && test.result?.ok).length
                return (
                  <section key={group.id} className="rounded-lg border border-border">
                    <h4>
                      <button
                        type="button"
                        aria-expanded={open}
                        aria-controls={`ai-models-${group.id}`}
                        onClick={() => setOpenGroups((current) => (open ? current.filter((id) => id !== group.id) : [...current, group.id]))}
                        className="flex min-h-12 w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-4 py-2.5 text-left hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none', !open && '-rotate-90')} aria-hidden="true" />
                        <span className="text-sm font-semibold">{group.label}</span>
                        <span className="text-xs text-muted-foreground">
                          {inherited === group.steps.length
                            ? `All ${group.steps.length} use the default`
                            : `${inherited} of ${group.steps.length} use the default`}
                        </span>
                        <span className="ml-auto flex items-center gap-2 text-xs">
                          {failing > 0 && <span className="rounded-full bg-destructive/10 px-2 py-0.5 font-medium text-destructive">{failing} not working</span>}
                          {failing === 0 && passing > 0 && <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">{passing} of {group.steps.length} tested</span>}
                          {custom > 0 && <span className="rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary">{custom} custom</span>}
                        </span>
                      </button>
                    </h4>
                    {open && (
                      <div id={`ai-models-${group.id}`} className="divide-y border-t border-border px-4">
                        {group.steps.map((step) => row(step, stepModel(step)))}
                      </div>
                    )}
                  </section>
                )
              })}
            </div>
          </>
        )}
        <p className="border-t pt-4 text-xs text-muted-foreground">Changes apply to new requests for everyone in this workspace. Test sends one small request per step to its model on your AI key, to check the step works there; the host lookup test also runs a web search. Tests use no credits.</p>
      </CardContent>

      <AlertDialog open={confirmTestAll} onOpenChange={setConfirmTestAll}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Test all {TOTAL_STEPS} steps?</AlertDialogTitle>
            <AlertDialogDescription>
              This sends one small request per step to its model, on your own AI key. The host lookup also runs one web search. Your provider bills you for them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void stepTests.runAll(ALL_STEP_IDS)}>Run the tests</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmReset} onOpenChange={setConfirmReset}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset all steps to the default?</AlertDialogTitle>
            <AlertDialogDescription>
              {customCount} {customCount === 1 ? 'step goes' : 'steps go'} back to {defaultName}. The default model itself does not change.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => resetMutation.mutate(customTargets)}>Reset all</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
