import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { defaultAiProvider, workspaceAiKeysQueryKey } from '@/lib/aiModelGroups'
import {
  getWorkspaceAiKeys,
  testWorkspaceAiKey,
  type WorkspaceAiKeyTestResult,
  type WorkspaceAiProvider,
} from '@/services/workspaceStaff'

export interface AiProviderInfo {
  id: WorkspaceAiProvider
  name: string
  /** What the provider's keys start with, for showing a saved one masked. */
  keyPrefix: string
  consoleUrl: string
}

export const AI_PROVIDERS: AiProviderInfo[] = [
  { id: 'anthropic', name: 'Claude', keyPrefix: 'sk-ant-', consoleUrl: 'https://console.anthropic.com/settings/keys' },
  { id: 'openai', name: 'OpenAI', keyPrefix: 'sk-', consoleUrl: 'https://platform.openai.com/api-keys' },
  { id: 'openrouter', name: 'OpenRouter', keyPrefix: 'sk-or-', consoleUrl: 'https://openrouter.ai/settings/keys' },
]

export const aiProviderInfo = (id: WorkspaceAiProvider): AiProviderInfo => (
  AI_PROVIDERS.find((item) => item.id === id) ?? AI_PROVIDERS[0]
)

/** What a test said. "unavailable" is a server without the test action. */
export type AiTestOutcome = WorkspaceAiKeyTestResult | 'unavailable'

export const AI_TEST_MESSAGE: Record<AiTestOutcome, string> = {
  valid: 'Connection test passed.',
  invalid: 'The provider rejected this key. Replace it to keep AI features running.',
  unreachable: 'The provider did not answer. Try again in a minute.',
  unavailable: 'Testing a saved key is not available yet.',
}

/**
 * The workspace's AI keys and the last test of each, shared by the Billing
 * row and its panel so both say the same thing. A saved key and a passed test
 * are separate facts: the outcome is only ever what a test just returned.
 */
export function useAiConnection(workspaceId: string, enabled: boolean) {
  const keysQuery = useQuery({
    queryKey: workspaceAiKeysQueryKey(workspaceId),
    queryFn: () => getWorkspaceAiKeys(workspaceId),
    enabled: Boolean(workspaceId) && enabled,
    retry: false,
  })
  const [outcomes, setOutcomes] = useState<Partial<Record<WorkspaceAiProvider, AiTestOutcome>>>({})
  const setOutcome = (provider: WorkspaceAiProvider, outcome: AiTestOutcome | null) => setOutcomes((current) => {
    const next = { ...current }
    if (outcome) next[provider] = outcome
    else delete next[provider]
    return next
  })
  const testMutation = useMutation({
    mutationFn: (provider: WorkspaceAiProvider) => testWorkspaceAiKey(workspaceId, provider),
    onMutate: (provider) => setOutcome(provider, null),
    onSuccess: (result, provider) => setOutcome(provider, result),
    // A server without the test action answers INVALID_ACTION; anything else
    // is a failure to ask, not an answer about the key.
    onError: (error, provider) => setOutcome(provider, (error as { code?: string }).code === 'INVALID_ACTION' ? 'unavailable' : 'unreachable'),
  })

  return {
    keysQuery,
    keys: keysQuery.data,
    activeProvider: defaultAiProvider(keysQuery.data),
    outcomes,
    clearOutcome: (provider: WorkspaceAiProvider) => setOutcome(provider, null),
    /** The provider being tested right now, if any. */
    testing: testMutation.isPending ? testMutation.variables ?? null : null,
    test: (provider: WorkspaceAiProvider) => { if (!testMutation.isPending) testMutation.mutate(provider) },
  }
}

export type AiConnection = ReturnType<typeof useAiConnection>
