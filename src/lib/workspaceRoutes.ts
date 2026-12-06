export const MY_WORKSPACE_BASE_HREF = '/app'

export type WorkspaceModule =
  | 'onboarding'
  | 'podcast-finder'
  | 'podcast-database'
  | 'client-podcast-system'
  | 'prospects'
  | 'clients'
  | 'client-campaigns'
  | 'replies'
  | 'relationships'
  | 'mailboxes'
  | 'university'
  | 'settings'

const WORKSPACE_MODULES = new Set<WorkspaceModule>([
  'onboarding',
  'podcast-finder',
  'podcast-database',
  'client-podcast-system',
  'prospects',
  'clients',
  'client-campaigns',
  'replies',
  'relationships',
  'mailboxes',
  'university',
  'settings',
])

export function selectedWorkspaceBaseHref(workspaceId: string): string {
  return `${MY_WORKSPACE_BASE_HREF}/workspaces/${workspaceId.toLowerCase()}`
}

export function workspaceModuleHref(baseHref: string, module: WorkspaceModule): string {
  return `${baseHref}/${module}`
}

/** The client's Shortlist tab, where the pitch flow starts and returns to. */
export function clientShortlistHref(baseHref: string, clientId: string): string {
  return `${baseHref}/clients/${encodeURIComponent(clientId)}?tab=shortlist`
}

/**
 * The pitch page for one shortlisted podcast. Addressed by the shortlist row,
 * so the same podcast on two clients is two pages, each with its own draft.
 */
export function clientPitchHref(baseHref: string, clientId: string, shortlistPodcastId: string): string {
  return `${baseHref}/clients/${encodeURIComponent(clientId)}/podcasts/${encodeURIComponent(shortlistPodcastId)}/pitch`
}

export function workspaceModuleFromPath(pathname: string): WorkspaceModule {
  if (pathname.includes('/podcast-finder')) return 'podcast-finder'
  if (pathname.includes('/prospect-dashboards')) return 'prospects'
  // An open prospect belongs to its workspace; switching lands on the other's list.
  if (/\/prospects(\/|$)/u.test(pathname)) return 'prospects'
  if (pathname.includes('/client-campaigns')) return 'client-campaigns'
  if (pathname.includes('/settings')) return 'settings'

  const segments = pathname.split('/').filter(Boolean)
  const candidate = segments.at(-1)
  return candidate && WORKSPACE_MODULES.has(candidate as WorkspaceModule)
    ? candidate as WorkspaceModule
    : 'clients'
}

export type PlatformWorkspaceTab = 'overview' | 'team' | 'billing'

/**
 * One workspace from the platform side: who owns it, its team, its money.
 * Overview is the bare address; the other tabs ride in the query string so a
 * link or a refresh lands on the same tab.
 */
export function platformWorkspaceHref(workspaceId: string, tab: PlatformWorkspaceTab = 'overview'): string {
  const base = `/app/platform/workspaces/${encodeURIComponent(workspaceId.toLowerCase())}`
  return tab === 'overview' ? base : `${base}?tab=${tab}`
}

/** That workspace's billing tab, which is where every billing link lands. */
export function platformBillingWorkspaceHref(workspaceId: string): string {
  return platformWorkspaceHref(workspaceId, 'billing')
}
