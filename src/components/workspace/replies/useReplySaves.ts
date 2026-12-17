import { useCallback, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { createHostRelationship } from '@/services/hostRelationships'
import type { WorkspaceRecentReply } from '@/services/workspaceCampaigns'
import type { ReplySaveState } from '@/components/workspace/replies/ReplyDetail'
import { hostKeys, relationshipInput, replyKey, replySender } from '@/components/workspace/replies/repliesModel'

const IDLE: ReplySaveState = { pending: false, error: null, outcome: null }

/**
 * Saving hosts from the Replies page to Relationships.
 *
 * A host is named by its show id and its address (hostKeys). While one save
 * for a host is in flight, any other save naming the same host is refused, so
 * a double click, or the same host answering two campaigns, sends one
 * request. The server's create is itself duplicate-safe, and success is only
 * shown once it has answered.
 */
export function useReplySaves(workspaceId: string) {
  const queryClient = useQueryClient()
  const inFlight = useRef(new Set<string>())
  // Host key → the relationship it now has, learned from saves on this page.
  const [added, setAdded] = useState<Map<string, string>>(() => new Map())
  const [states, setStates] = useState<Map<string, ReplySaveState>>(() => new Map())

  const mutation = useMutation({
    mutationFn: (reply: WorkspaceRecentReply) => createHostRelationship(workspaceId, relationshipInput(reply)),
  })

  const setState = (keys: string[], state: ReplySaveState) => setStates((current) => {
    const next = new Map(current)
    for (const key of keys) next.set(key, state)
    return next
  })

  const relationshipOf = useCallback((reply: WorkspaceRecentReply): string | null => {
    for (const key of [replyKey(reply), ...hostKeys(reply)]) {
      const id = added.get(key)
      if (id) return id
    }
    return reply.relationship_podcast_id ?? null
  }, [added])

  const stateOf = (reply: WorkspaceRecentReply): ReplySaveState => {
    for (const key of [replyKey(reply), ...hostKeys(reply)]) {
      const state = states.get(key)
      if (state) return state
    }
    return IDLE
  }

  const save = async (reply: WorkspaceRecentReply) => {
    const keys = hostKeys(reply)
    if (keys.length === 0 || relationshipOf(reply)) return
    if (keys.some((key) => inFlight.current.has(key))) return
    keys.forEach((key) => inFlight.current.add(key))
    const allKeys = [replyKey(reply), ...keys]
    setState(allKeys, { pending: true, error: null, outcome: null })
    try {
      const result = await mutation.mutateAsync(reply)
      setAdded((current) => {
        const next = new Map(current)
        for (const key of allKeys) next.set(key, result.podcast_id)
        return next
      })
      setState(allKeys, { pending: false, error: null, outcome: result.created ? 'created' : 'existing' })
      toast.success(result.created
        ? `${replySender(reply)} was added to Relationships.`
        : `${replySender(reply)} was already in Relationships.`)
      void queryClient.invalidateQueries({ queryKey: ['host-relationships', workspaceId] })
    } catch (error) {
      const message = error instanceof Error && error.message ? error.message : 'The host could not be added.'
      setState(allKeys, { pending: false, error: message, outcome: null })
      toast.error(message)
    } finally {
      keys.forEach((key) => inFlight.current.delete(key))
    }
  }

  return { relationshipOf, stateOf, save }
}
