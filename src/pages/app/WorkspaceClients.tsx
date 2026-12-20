import { useCallback, useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { Loader2, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/AuthContext'
import { ClientBriefBell } from '@/components/workspace/clients/ClientBriefBell'
import { ClientDirectory } from '@/components/workspace/clients/ClientDirectory'
import type { ClientPanelTab } from '@/components/workspace/clients/ClientDirectoryList'
import { SetupChecklist } from '@/components/workspace/SetupChecklist'
import { GmailReconnectBanner } from '@/components/workspace/WorkspaceGmailNotices'
import { WorkspaceLayout } from '@/components/workspace/WorkspaceLayout'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { CLIENT_DIRECTORY_VIEWS, CLIENT_STATUS_LABELS, type ClientDirectoryView } from '@/lib/clientListView'
import { normalizeWorkingClientId } from '@/lib/workingClient'
import {
  createWorkspaceClient,
  deleteWorkspaceClient,
  getWorkspaceClientDetail,
  getWorkspaceClients,
  updateWorkspaceClient,
  type ClientPortalEnableStatus,
  type WorkspaceClient,
  type WorkspaceClientInput,
} from '@/services/clients'
import { getAdminWorkspaceView, type AdminWorkspaceView } from '@/services/adminWorkspaces'
import { archiveOnboardingInstance, listWorkspaceOnboarding, purgeOnboardingInstance } from '@/services/workspaceOnboarding'
import { workspaceLogoUrl } from '@/lib/workspaceLogo'
import { openClientPortalPreview, PORTAL_POPUP_BLOCKED_MESSAGE } from '@/lib/clientPortalPreview'
import { MY_WORKSPACE_BASE_HREF, selectedWorkspaceBaseHref } from '@/lib/workspaceRoutes'
import '@/components/workspace/clients/clientDirectory.css'

const DUPLICATE_SUBMIT = 'Already saving.'
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const emptyClient: WorkspaceClientInput = {
  name: '',
  email: '',
  contact_person: '',
  linkedin_url: '',
  website: '',
  status: 'active',
  notes: '',
}

const PANEL_TABS: ClientPanelTab[] = ['overview', 'brief', 'pipeline']

interface WorkspaceClientsProps {
  platformWorkspaceId?: string
}

interface StatusChange {
  client: WorkspaceClient
  status: WorkspaceClient['status']
  /** This change is the Undo of an earlier one, so it offers no Undo of its own. */
  undo?: boolean
}

function validatePlatformWorkspaceView(view: AdminWorkspaceView, workspaceId: string): AdminWorkspaceView {
  if (
    view.workspace.id !== workspaceId
    || view.workspace.is_default
    || view.workspace.status !== 'active'
    || view.viewer.workspace_id !== workspaceId
    || view.viewer.role !== 'owner'
    || !view.viewer.email
    || view.clients.some((client) => client.workspace_id !== workspaceId)
  ) {
    throw new Error('The selected workspace response did not match the workspace address.')
  }
  return view
}


// What the save did to the client's portal, as a line under the toast. A
// portal comes with every client that has an email; the client sets the
// password through the setup link on the client's Sharing tab.
const portalStatusNote = (status: ClientPortalEnableStatus | undefined, edited: boolean): string | undefined => {
  if (status === 'enabled' || status === 'already_enabled') {
    return edited
      ? 'The client portal now signs in with the new email, with no password yet. Send a setup link from the Sharing tab.'
      : 'Their client portal is ready. Send the setup link from the Sharing tab.'
  }
  if (status === 'email_in_use') return 'No client portal yet: another portal already signs in with this email.'
  if (status === 'owner_required') return 'The workspace owner can turn on the client portal from the Sharing tab.'
  if (status === 'failed') return 'The client portal could not be turned on. Turn it on from the Sharing tab.'
  return undefined
}

const WorkspaceClients = ({ platformWorkspaceId }: WorkspaceClientsProps) => {
  const { canWriteClients, isPlatformAdmin, membership, user, workspace } = useAuth()
  const queryClient = useQueryClient()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<WorkspaceClient | null>(null)
  const [deleting, setDeleting] = useState<WorkspaceClient | null>(null)
  const [form, setForm] = useState<WorkspaceClientInput>(emptyClient)
  const isPlatformWorkspace = platformWorkspaceId !== undefined
  const selectedWorkspaceId = (platformWorkspaceId || '').toLowerCase()
  const validSelectedWorkspaceId = UUID_PATTERN.test(selectedWorkspaceId)
  const tenantWorkspaceId = workspace?.id || ''
  const tenantQueryKey = ['tenant', user?.id || 'unknown', tenantWorkspaceId, 'clients'] as const
  const platformQueryKey = ['platform', user?.id || 'unknown', 'workspace', selectedWorkspaceId, 'clients'] as const

  const tenantClientsQuery = useQuery({
    queryKey: tenantQueryKey,
    queryFn: () => getWorkspaceClients(tenantWorkspaceId),
    enabled: !isPlatformWorkspace && Boolean(tenantWorkspaceId),
  })

  const platformQuery = useQuery({
    queryKey: platformQueryKey,
    queryFn: async ({ signal }) => validatePlatformWorkspaceView(
      await getAdminWorkspaceView(selectedWorkspaceId, signal),
      selectedWorkspaceId,
    ),
    enabled: isPlatformWorkspace && validSelectedWorkspaceId,
    retry: false,
    gcTime: 0,
  })

  useEffect(() => {
    if (!isPlatformWorkspace && tenantClientsQuery.error) {
      toast.error(tenantClientsQuery.error instanceof Error ? tenantClientsQuery.error.message : 'Unable to load clients.')
    }
  }, [isPlatformWorkspace, tenantClientsQuery.error])

  const effectiveWorkspace = isPlatformWorkspace
    ? platformQuery.data?.workspace || null
    : workspace
  const workspaceId = effectiveWorkspace?.id || ''
  const clients = isPlatformWorkspace
    ? platformQuery.data?.clients || []
    : tenantClientsQuery.data || []
  const clientsLoading = isPlatformWorkspace
    ? validSelectedWorkspaceId && platformQuery.isLoading
    : tenantClientsQuery.isLoading
  const clientsError = isPlatformWorkspace
    ? !validSelectedWorkspaceId
      ? new Error('The workspace address is invalid.')
      : platformQuery.error
    : tenantClientsQuery.error
  const refetchClients = isPlatformWorkspace ? platformQuery.refetch : tenantClientsQuery.refetch
  const activeQueryKey = isPlatformWorkspace ? platformQueryKey : tenantQueryKey
  const managementEnabled = isPlatformWorkspace || canWriteClients
  // Opening a client's portal is owner-only on the server (owner or platform
  // admin); the row button follows the same rule rather than offering a refusal.
  const canOpenPortals = isPlatformWorkspace || isPlatformAdmin || membership?.role === 'owner'
  const [portalOpeningId, setPortalOpeningId] = useState<string | null>(null)
  const openPortal = async (client: WorkspaceClient) => {
    if (portalOpeningId || !workspaceId) return
    setPortalOpeningId(client.id)
    try {
      if (!(await openClientPortalPreview(workspaceId, client.id))) toast.error(PORTAL_POPUP_BLOCKED_MESSAGE)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The portal could not be opened.')
    } finally {
      setPortalOpeningId(null)
    }
  }
  /*
   * The tab and the client open in the details panel live in the address, so
   * a link, a reload and the browser's back button all land where they should.
   * Not ?client=: that names the working client on other pages, and inspecting
   * a client here must not change it.
   */
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedView = searchParams.get('view') as ClientDirectoryView | null
  const view: ClientDirectoryView = requestedView && CLIENT_DIRECTORY_VIEWS.includes(requestedView) ? requestedView : 'all'
  const panelClientId = normalizeWorkingClientId(searchParams.get('details'))
  const requestedTab = searchParams.get('tab') as ClientPanelTab | null
  const panelTab: ClientPanelTab = requestedTab && PANEL_TABS.includes(requestedTab) ? requestedTab : 'overview'
  const updateAddress = useCallback((change: (params: URLSearchParams) => void, replace = false) => {
    setSearchParams((current) => {
      const params = new URLSearchParams(current)
      change(params)
      return params
    }, { replace })
  }, [setSearchParams])
  const setView = (next: ClientDirectoryView) => updateAddress((params) => {
    if (next === 'all') params.delete('view')
    else params.set('view', next)
  }, true)
  const openPanel = (client: WorkspaceClient, tab: ClientPanelTab) => updateAddress((params) => {
    params.set('details', client.id.toLowerCase())
    if (tab === 'overview') params.delete('tab')
    else params.set('tab', tab)
    // Moving between a panel's tabs is not a step to go back through.
  }, panelClientId === client.id.toLowerCase())
  const closePanel = useCallback(() => updateAddress((params) => {
    params.delete('details')
    params.delete('tab')
  }, true), [updateAddress])

  // A client edit is also what the pipeline and the client record show, so
  // both are refreshed with the list rather than left serving the old name or
  // status until their own cache expires.
  const invalidateClientCaches = async (clientId?: string) => {
    const scope = isPlatformWorkspace ? 'platform' : 'tenant'
    const userKey = user?.id || 'unknown'
    const canonicalWorkspaceId = workspaceId.toLowerCase()
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: activeQueryKey }),
      queryClient.invalidateQueries({ queryKey: ['setup-checklist', canonicalWorkspaceId, 'clients'] }),
      queryClient.invalidateQueries({ queryKey: ['workspace-client-podcast-system', userKey, canonicalWorkspaceId] }),
      // The header's selector lists clients by name and drops the ones that stop being active.
      queryClient.invalidateQueries({ queryKey: ['workspace-working-client', canonicalWorkspaceId] }),
      clientId
        ? queryClient.invalidateQueries({
          queryKey: [scope, userKey, 'workspace', canonicalWorkspaceId, 'client', clientId.toLowerCase()],
        })
        : Promise.resolve(),
    ])
  }
  const baseHref = isPlatformWorkspace
    ? selectedWorkspaceBaseHref(selectedWorkspaceId)
    : MY_WORKSPACE_BASE_HREF

  // Enter-key repeat fires the form submit synchronously, before the
  // button's disabled state re-renders, so a create could POST twice and
  // duplicate the client (no unique constraint upstream). A ref, not
  // saveMutation.isPending: the mutationFn closes over the render it was
  // created in, where isPending is still false.
  const saveInFlight = useRef(false)
  const saveMutation = useMutation({
    mutationFn: async () => {
      if (saveInFlight.current) throw new Error(DUPLICATE_SUBMIT)
      saveInFlight.current = true
      if (!workspaceId) throw new Error('Workspace is unavailable.')
      if (!form.name.trim()) throw new Error('Client name is required.')
      return editing
        ? updateWorkspaceClient(workspaceId, editing.id, form)
        : createWorkspaceClient(workspaceId, form)
    },
    onSettled: (_data, error) => {
      // The refused duplicate settles too; only the save that set the flag
      // clears it, once its success handler has closed the dialog.
      if (error instanceof Error && error.message === DUPLICATE_SUBMIT) return
      saveInFlight.current = false
    },
    onSuccess: async (saved) => {
      await invalidateClientCaches(editing?.id)
      setDialogOpen(false)
      setEditing(null)
      setForm(emptyClient)
      toast.success(editing ? 'Client updated.' : 'Client added.', {
        description: portalStatusNote(saved?.portal_status, Boolean(editing)),
      })
    },
    onError: (error) => {
      // The refused repeat is not news; the first submit is still saving.
      if (error instanceof Error && error.message === DUPLICATE_SUBMIT) return
      toast.error(error instanceof Error ? error.message : 'Unable to save client.')
    },
  })

  /*
   * A client with a client intake on file cannot be deleted while the intake
   * exists: the database keeps intake answers until someone purges them on
   * purpose. So the dialog looks the intakes up, says that removing the client
   * deletes them too, and on confirmation purges each one (the server's own
   * archive-then-purge, which also deletes the uploaded files) before the
   * client. A viewer who cannot read intakes gets the server's refusal instead.
   */
  const deletingId = deleting?.id.toLowerCase() || ''
  const deletingIntakesQuery = useQuery({
    queryKey: ['workspace-client-removal-intakes', workspaceId.toLowerCase(), deletingId],
    queryFn: async () => {
      const { instances } = await listWorkspaceOnboarding(workspaceId, ['instances'])
      return instances.filter((instance) => instance.client_id.toLowerCase() === deletingId)
    },
    enabled: Boolean(workspaceId && deletingId),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })
  const deletingIntakes = deletingIntakesQuery.data ?? []
  const deleteMutation = useMutation({
    mutationFn: async (client: WorkspaceClient) => {
      if (!workspaceId) throw new Error('Workspace is unavailable.')
      for (const intake of deletingIntakes) {
        try {
          if (!intake.archived_at) await archiveOnboardingInstance(workspaceId, intake.id)
          await purgeOnboardingInstance(workspaceId, intake.id)
        } catch (error) {
          const reason = error instanceof Error ? error.message : 'The intake could not be deleted.'
          throw new Error(`${client.name} was not removed. Its client intake could not be deleted: ${reason}`)
        }
      }
      await deleteWorkspaceClient(workspaceId, client.id)
    },
    onSuccess: async (_data, client) => {
      if (panelClientId === client.id.toLowerCase()) closePanel()
      await invalidateClientCaches(client.id)
      setDeleting(null)
      toast.success('Client removed.')
    },
    onError: (error, client) => {
      // An intake may already be gone even though the client is not.
      void invalidateClientCaches(client.id)
      void deletingIntakesQuery.refetch()
      toast.error(error instanceof Error ? error.message : 'Unable to remove client.')
    },
  })

  /*
   * Pause, resume, archive and restore are the client's stored status. The
   * only update the server offers writes the whole record, and a changed email
   * resets the client's portal, so the record is read again first and sent
   * back as it stands now with the new status. The list's copy may be older
   * than a teammate's edit. A client whose status has moved since the row was
   * drawn is left alone: the person asked to change what they were shown.
   */
  const statusMutation = useMutation({
    mutationFn: async ({ client, status }: StatusChange) => {
      if (!workspaceId) throw new Error('Workspace is unavailable.')
      const { client: current } = await getWorkspaceClientDetail(workspaceId, client.id)
      if (current.status !== client.status) {
        throw new Error(`${current.name} was changed by someone else. The list has been refreshed.`)
      }
      return updateWorkspaceClient(workspaceId, client.id, {
        name: current.name,
        email: current.email || '',
        contact_person: current.contact_person || '',
        linkedin_url: current.linkedin_url || '',
        website: current.website || '',
        notes: current.notes || '',
        status,
      })
    },
    onSuccess: async (saved, { client, status, undo }) => {
      await invalidateClientCaches(client.id)
      // The status the server returned, never the one that was asked for.
      const savedStatus = saved?.status || status
      if (undo) {
        toast.success('Change undone.')
        return
      }
      toast.success(`${client.name} is now ${CLIENT_STATUS_LABELS[savedStatus].toLowerCase()}.`, {
        action: {
          label: 'Undo',
          onClick: () => statusMutation.mutate({ client: { ...client, status: savedStatus }, status: client.status, undo: true }),
        },
      })
    },
    onError: (error, { client }) => {
      void invalidateClientCaches(client.id)
      toast.error(error instanceof Error ? error.message : 'Unable to update the client.')
    },
  })
  const setClientStatus = (client: WorkspaceClient, status: WorkspaceClient['status']) => {
    if (!managementEnabled || statusMutation.isPending || client.status === status) return
    statusMutation.mutate({ client, status })
  }

  const openCreate = () => {
    if (!managementEnabled) return
    setEditing(null)
    setForm(emptyClient)
    setDialogOpen(true)
  }

  /*
   * ?new=1 opens the create dialog on arrival: other pages (the Podcast
   * Finder's client picker) link straight to adding a client. The parameter
   * is consumed so a refresh or a back step does not reopen it.
   */
  const createRequested = searchParams.get('new') === '1'
  useEffect(() => {
    if (!createRequested) return
    setSearchParams((current) => {
      const params = new URLSearchParams(current)
      params.delete('new')
      return params
    }, { replace: true })
    if (!managementEnabled) return
    setEditing(null)
    setForm(emptyClient)
    setDialogOpen(true)
  }, [createRequested, managementEnabled, setSearchParams])

  const openEdit = (client: WorkspaceClient) => {
    if (!managementEnabled) return
    setEditing(client)
    setForm({
      name: client.name,
      email: client.email || '',
      contact_person: client.contact_person || '',
      linkedin_url: client.linkedin_url || '',
      website: client.website || '',
      status: client.status,
      notes: client.notes || '',
    })
    setDialogOpen(true)
  }

  if (!isPlatformWorkspace && !workspace) {
    return (
      <WorkspaceLayout>
        <Card><CardHeader><CardTitle>Workspace unavailable</CardTitle><CardDescription>Your account does not have an active workspace.</CardDescription></CardHeader></Card>
      </WorkspaceLayout>
    )
  }

  const platformWorkspace = isPlatformWorkspace
    ? {
        workspaceId: selectedWorkspaceId,
        workspaceName: effectiveWorkspace?.name || 'Client workspace',
        logoUrl: workspaceLogoUrl(
          effectiveWorkspace?.id,
          effectiveWorkspace?.logo_path,
          effectiveWorkspace?.logo_updated_at,
        ),
        baseHref: selectedWorkspaceBaseHref(selectedWorkspaceId),
      }
    : undefined

  return (
    <WorkspaceLayout
      platformWorkspace={platformWorkspace}
      variant="directory"
      hidePageName
      headerActions={clients.length > 0 ? (
        <ClientBriefBell
          clients={clients}
          onOpenBrief={(client) => openPanel(client, 'brief')}
          onViewAll={() => setView('needs-brief')}
        />
      ) : undefined}
    >
      <div className="cdir">
        <div className="cdir-title">
          <h1>Clients</h1>
          {managementEnabled && (
            <button type="button" className="cdir-btn cdir-primary" onClick={openCreate}>
              <Plus aria-hidden="true" size={18} />Add client
            </button>
          )}
        </div>

        {/* A broken Gmail connection puts client emails back on the platform
            address. This is the page everyone lands on, so it says so here. */}
        <div className="cdir-notices">
          <GmailReconnectBanner
            workspaceId={workspaceId}
            settingsHref={`${baseHref}/settings`}
            enabled={managementEnabled}
          />
          {/* Unfinished setup stays above the directory; once every required
              step is done it steps aside and the clients are the page. */}
          {managementEnabled && workspaceId && (
            <SetupChecklist
              workspaceId={workspaceId}
              baseHref={baseHref}
              canManage={managementEnabled}
              onAddClient={openCreate}
              hideWhenComplete
            />
          )}
        </div>

        {clientsLoading ? (
          <div className="cdir-state" role="status"><Loader2 aria-hidden="true" className="h-7 w-7 animate-spin" /><span className="sr-only">Loading clients…</span></div>
        ) : clientsError ? (
          <div className="cdir-state">
            <b>Clients could not be loaded</b>
            <p>{clientsError instanceof Error ? clientsError.message : 'Check your connection and try again.'}</p>
            {validSelectedWorkspaceId || !isPlatformWorkspace ? (
              <button type="button" className="cdir-btn cdir-outline" onClick={() => void refetchClients()}>Try again</button>
            ) : null}
          </div>
        ) : (
          <ClientDirectory
            workspaceId={workspaceId}
            scope={isPlatformWorkspace ? 'platform' : 'tenant'}
            userId={user?.id || 'unknown'}
            baseHref={baseHref}
            clients={clients}
            canManage={managementEnabled}
            canOpenPortals={canOpenPortals}
            busyClientId={portalOpeningId || (statusMutation.isPending ? statusMutation.variables?.client.id ?? null : null)}
            view={view}
            onView={setView}
            panelClientId={panelClientId}
            panelTab={panelTab}
            onOpenPanel={openPanel}
            onClosePanel={closePanel}
            onAdd={openCreate}
            onEdit={openEdit}
            onRemove={setDeleting}
            onSetStatus={setClientStatus}
            onOpenPortal={(client) => void openPortal(client)}
            onBriefSaved={() => invalidateClientCaches()}
          />
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) setEditing(null) }}>
        <DialogContent className="max-w-xl">
          <DialogHeader><DialogTitle>{editing ? 'Edit client' : 'Add client'}</DialogTitle><DialogDescription>{editing ? 'Update this client inside your private workspace.' : 'Create a client visible only inside your private workspace.'}</DialogDescription></DialogHeader>
          <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); saveMutation.mutate() }}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2"><Label htmlFor="client-name">Client name</Label><Input id="client-name" required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></div>
              <div className="space-y-2"><Label htmlFor="client-email">Email</Label><Input id="client-email" type="email" value={form.email || ''} onChange={(event) => setForm({ ...form, email: event.target.value })} /></div>
              <div className="space-y-2"><Label htmlFor="client-contact">Contact person</Label><Input id="client-contact" value={form.contact_person || ''} onChange={(event) => setForm({ ...form, contact_person: event.target.value })} /></div>
              <div className="space-y-2"><Label htmlFor="client-website">Website</Label><Input id="client-website" type="text" inputMode="url" value={form.website || ''} onChange={(event) => setForm({ ...form, website: event.target.value })} /></div>
              <div className="space-y-2"><Label htmlFor="client-status">Status</Label><Select value={form.status} onValueChange={(value: WorkspaceClientInput['status']) => setForm({ ...form, status: value })}><SelectTrigger id="client-status"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="active">Active</SelectItem><SelectItem value="paused">Paused</SelectItem><SelectItem value="churned">Archived</SelectItem></SelectContent></Select></div>
              <div className="space-y-2 sm:col-span-2"><Label htmlFor="client-linkedin">LinkedIn URL</Label><Input id="client-linkedin" type="text" inputMode="url" value={form.linkedin_url || ''} onChange={(event) => setForm({ ...form, linkedin_url: event.target.value })} /></div>
              <div className="space-y-2 sm:col-span-2"><Label htmlFor="client-notes">Notes</Label><Textarea id="client-notes" value={form.notes || ''} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></div>
            </div>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button><Button type="submit" disabled={saveMutation.isPending}>{saveMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{editing ? 'Save changes' : 'Add client'}</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(deleting)} onOpenChange={(open) => { if (!open && !deleteMutation.isPending) setDeleting(null) }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Remove client?</DialogTitle><DialogDescription>This permanently removes {deleting?.name} and may remove connected records. This action cannot be undone.</DialogDescription></DialogHeader>
          {deletingIntakes.length > 0 && (
            <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
              {deleting?.name} has {deletingIntakes.length === 1 ? 'a client intake' : `${deletingIntakes.length} client intakes`} on file.
              Removing the client also permanently deletes {deletingIntakes.length === 1 ? 'that intake' : 'those intakes'}: the answers and any files the client uploaded.
            </p>
          )}
          <DialogFooter><Button variant="outline" disabled={deleteMutation.isPending} onClick={() => setDeleting(null)}>Cancel</Button><Button variant="destructive" disabled={deleteMutation.isPending || deletingIntakesQuery.isLoading} onClick={() => deleting && deleteMutation.mutate(deleting)}>{(deleteMutation.isPending || deletingIntakesQuery.isLoading) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{deletingIntakes.length > 0 ? 'Remove client and intake' : 'Remove client'}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </WorkspaceLayout>
  )
}

export default WorkspaceClients
