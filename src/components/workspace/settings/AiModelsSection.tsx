import { WorkspaceAiKeysCard } from '@/components/workspace/WorkspaceAiKeysCard'
import { WorkspaceAiModelsCard } from '@/components/workspace/WorkspaceAiModelsCard'
import { SettingsSectionHeader } from '@/components/workspace/settings/SettingsSectionHeader'

interface AiModelsSectionProps {
  workspaceId: string
  /** The element a link or a search result pointed at, without the #. */
  targetId: string | null
}

const STEP_PREFIX = 'ai-model-'

/**
 * The workspace's AI key and which model each step runs on. Keys and model
 * choices save as they are made and are not part of the review: a key is a
 * credential, and a model choice applies to the next request either way.
 */
export const AiModelsSection = ({ workspaceId, targetId }: AiModelsSectionProps) => (
  <div className="max-w-4xl space-y-6">
    <SettingsSectionHeader
      title="AI models"
      description="Your own AI key, and the model each step of research, pitching and review runs on. Choices here save as you make them."
    />
    <section id="ai-keys" aria-label="AI provider and key" className="min-w-0 scroll-mt-24">
      <WorkspaceAiKeysCard workspaceId={workspaceId} />
    </section>
    <WorkspaceAiModelsCard
      workspaceId={workspaceId}
      openStepId={targetId?.startsWith(STEP_PREFIX) ? targetId.slice(STEP_PREFIX.length) : null}
    />
  </div>
)
