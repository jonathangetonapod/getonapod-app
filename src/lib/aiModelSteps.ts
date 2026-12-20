import { RESEARCH_PROMPT_DEFAULTS_BY_ID, type ResearchPromptId } from '@/lib/researchPromptDefaults'
import type { WorkspaceAiModelStepId } from '@/services/workspaceCampaigns'

/**
 * Where a step's model is stored. Research and pitch stages keep theirs with
 * the stage's prompt (also editable on the Pitch page); every other step keeps
 * it in the workspace's model settings.
 */
export type AiModelTarget =
  | { kind: 'step'; id: 'default' | WorkspaceAiModelStepId }
  | { kind: 'stage'; id: ResearchPromptId }

export interface AiModelStep {
  /** The step's id, which is also the id its test runs under. */
  id: string
  label: string
  description: string
  target: AiModelTarget
}

export interface AiModelStepGroup {
  id: string
  label: string
  steps: AiModelStep[]
}

// The inbox stages are retired, so they are not offered.
const STAGE_IDS: ResearchPromptId[] = [
  'podcast_research', 'host_info', 'guest_info', 'host_name_extractor', 'find_topics', 'write_email', 'clean_email',
]

const stage = (id: ResearchPromptId): AiModelStep => ({
  id,
  label: RESEARCH_PROMPT_DEFAULTS_BY_ID[id].label,
  description: RESEARCH_PROMPT_DEFAULTS_BY_ID[id].description,
  target: { kind: 'stage', id },
})

const step = (id: WorkspaceAiModelStepId, label: string, description: string): AiModelStep => ({
  id, label, description, target: { kind: 'step', id },
})

/** Every step a workspace can point at a model of its own, in the groups Settings shows them in. */
export const AI_MODEL_STEP_GROUPS: AiModelStepGroup[] = [
  { id: 'research', label: 'Research & pitching', steps: STAGE_IDS.map(stage) },
  {
    id: 'review',
    label: 'Review & discovery',
    steps: [
      step('research_structure', 'Research summary', 'Turns finished research into the show summary, fit reasons and pitch angles.'),
      step('pitch_fact_check', 'Pitch fact-check', 'Checks each drafted pitch for claims the research does not support.'),
      step('host_discovery', 'Host LinkedIn lookup', 'Searches the web for the host’s LinkedIn profile during an email unlock.'),
      step('fit_scoring', 'Fit scoring', 'Scores how well shows fit a client in the finder and on the shortlist.'),
      step('search_queries', 'Search queries', 'Drafts podcast search queries for a client or prospect.'),
    ],
  },
  {
    id: 'automation',
    label: 'Dashboards & automation',
    steps: [
      step('prospect_dashboard', 'Prospect dashboards', 'Ranks shows and writes the fit explanations when a dashboard is built.'),
      step('autopilot', 'Autopilot', 'Drafts searches and scores new shows for autopilot clients each week.'),
      step('profile_drafts', 'Profile drafts', 'Drafts client pitch profiles from onboarding answers and research.'),
    ],
  },
]

export const AI_MODEL_STEPS: AiModelStep[] = AI_MODEL_STEP_GROUPS.flatMap((group) => group.steps)

/** The id of a step's model select, which search and links open and focus. */
export const aiModelFieldId = (stepId: string) => `ai-model-${stepId}`
