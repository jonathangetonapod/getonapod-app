import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowUpRight, Bot, Eye, Loader2, Pencil, Plus, Search, Trash2, Users } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/AuthContext'
import { SetupChecklist } from '@/components/workspace/SetupChecklist'
import { GmailReconnectBanner } from '@/components/workspace/WorkspaceGmailNotices'
import { WorkspaceLayout } from '@/components/workspace/WorkspaceLayout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { RowMenu } from '@/components/workspace/RowMenu'
import { displayClientWebsite } from '@/lib/clientWebsite'
import { CLIENT_SORT_LABELS, CLIENT_STATUS_FILTER_LABELS, clientListView, type ClientListSort, type ClientStatusFilter } from '@/lib/clientListView'
import {
  createWorkspaceClient,
  deleteWorkspaceClient,
  getWorkspaceClients,
  updateWorkspaceClient,
  type ClientPortalEnableStatus,
  type WorkspaceClient,
  type WorkspaceClientInput,
} from '@/services/clients'
import { getAdminWorkspaceView, type AdminWorkspaceView } from '@/services/adminWorkspaces'
import { workspaceLogoUrl } from '@/lib/workspaceLogo'
import { openClientPortalPreview, PORTAL_POPUP_BLOCKED_MESSAGE } from '@/lib/clientPortalPreview'
import { MY_WORKSPACE_BASE_HREF, selectedWorkspaceBaseHref } from '@/lib/workspaceRoutes'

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

interface WorkspaceClientsProps {
  platformWorkspaceId?: string
  mode?: 'manage' | 'research'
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

const WorkspaceClients = ({ platformWorkspaceId, mode = 'manage' }: WorkspaceClientsProps) => {
  const { canWriteClients, isPlatformAdmin, membership, user, workspace } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<WorkspaceClient | null>(null)
  const [deleting, setDeleting] = useState<WorkspaceClient | null>(null)
  const [form, setForm] = useState<WorkspaceClientInput>(emptyClient)
  const [clientSearch, setClientSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<ClientStatusFilter>('all')
  const [clientSort, setClientSort] = useState<ClientListSort>('status')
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
  const workspaceClients = isPlatformWorkspace
    ? platformQuery.data?.clients || []
    : tenantClientsQuery.data || []
  const clients = mode === 'research'
    ? workspaceClients.filter((client) => client.status === 'active')
    : workspaceClients
  const visibleClients = clientListView(clients, { search: clientSearch, status: statusFilter, sort: clientSort })
  const listNarrowed = Boolean(clientSearch.trim()) || statusFilter !== 'all'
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
  const canOpenPortals = mode === 'manage' && (isPlatformWorkspace || isPlatformAdmin || membership?.role === 'owner')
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
      clientId
        ? queryClient.invalidateQueries({
          queryKey: [scope, userKey, 'workspace', canonicalWorkspaceId, 'client', clientId.toLowerCase()],
        })
        : Promise.resolve(),
    ])
  }
  const showManagementControls = mode === 'manage' && managementEnabled
  const clientBaseHref = isPlatformWorkspace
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

  const deleteMutation = useMutation({
    mutationFn: async (client: WorkspaceClient) => {
      if (!workspaceId) throw new Error('Workspace is unavailable.')
      await deleteWorkspaceClient(workspaceId, client.id)
    },
    onSuccess: async (_data, client) => {
      await invalidateClientCaches(client.id)
      setDeleting(null)
      toast.success('Client removed.')
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'Unable to remove client.'),
  })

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
  const [searchParams, setSearchParams] = useSearchParams()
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
    <WorkspaceLayout platformWorkspace={platformWorkspace}>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">
              {mode === 'research' ? 'Podcast Finder' : 'Clients'}
            </h1>
            <p className="text-muted-foreground">
              {mode === 'research'
                ? `Choose a client in ${effectiveWorkspace?.name || 'this workspace'} to start podcast research.`
                : `Clients in ${effectiveWorkspace?.name || 'this workspace'}`}
            </p>
          </div>
          {showManagementControls && (
            <Button
              onClick={openCreate}
              disabled={!managementEnabled}
            >
              <Plus className="mr-2 h-4 w-4" />Add client
            </Button>
          )}
        </div>

        {/* The landing route is where a new workspace decides whether the
            product hangs together; the six things it must set up were spread
            over six screens with nothing saying which were done. */}
        {/* A broken Gmail connection puts client emails back on the platform
            address. This is the page everyone lands on, so it says so here. */}
        <GmailReconnectBanner
          workspaceId={workspaceId}
          settingsHref={`${platformWorkspace?.baseHref || MY_WORKSPACE_BASE_HREF}/settings`}
          enabled={showManagementControls}
        />

        {showManagementControls && workspaceId && (
          <SetupChecklist
            workspaceId={workspaceId}
            baseHref={platformWorkspace?.baseHref || MY_WORKSPACE_BASE_HREF}
            canManage={showManagementControls}
            onAddClient={managementEnabled ? openCreate : undefined}
          />
        )}

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Users className="h-5 w-5" />{mode === 'research' ? 'Choose a client' : 'Your clients'}</CardTitle>
            <CardDescription>
              {mode === 'research'
                ? 'Research is permanently bound to the workspace and active client you choose.'
                : 'Only members of this workspace can access these records.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {clientsLoading ? (
              <div className="flex min-h-40 items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-primary" /></div>
            ) : clientsError ? (
              <div className="flex min-h-40 flex-col items-center justify-center gap-3 text-center">
                <p className="font-medium text-destructive">Clients could not be loaded</p>
                <p className="max-w-md text-sm text-muted-foreground">
                  {clientsError instanceof Error ? clientsError.message : 'Check your connection and try again.'}
                </p>
                {validSelectedWorkspaceId || !isPlatformWorkspace ? (
                  <Button variant="outline" onClick={() => void refetchClients()}>Try again</Button>
                ) : null}
              </div>
            ) : clients.length === 0 ? (
              <div className="flex min-h-40 flex-col items-center justify-center gap-3 text-center">
                <Users className="h-10 w-10 text-muted-foreground" />
                <div>
                  <p className="font-medium">{mode === 'research' ? 'No active clients' : 'No clients yet'}</p>
                  <p className="text-sm text-muted-foreground">
                    {mode === 'research' ? 'Add or reactivate a client before starting podcast research.' : 'Add the first client to start a shortlist.'}
                  </p>
                </div>
                {showManagementControls ? (
                  <Button
                    onClick={openCreate}
                    variant="outline"
                    disabled={!managementEnabled}
                  >
                    <Plus className="mr-2 h-4 w-4" />Add client
                  </Button>
                ) : mode === 'research' ? (
                  <Button asChild variant="outline">
                    <Link to={`${clientBaseHref}/clients`}><Users className="mr-2 h-4 w-4" />Manage clients</Link>
                  </Button>
                ) : null}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                    <Input type="search" value={clientSearch} onChange={(event) => setClientSearch(event.target.value)} placeholder="Search name, contact, email or website" aria-label="Search clients" className="pl-9" />
                  </div>
                  <div className="flex gap-2">
                    <Select value={statusFilter} onValueChange={(value: ClientStatusFilter) => setStatusFilter(value)}>
                      <SelectTrigger className="w-full sm:w-40" aria-label="Filter by status"><SelectValue /></SelectTrigger>
                      <SelectContent>{(Object.keys(CLIENT_STATUS_FILTER_LABELS) as ClientStatusFilter[]).map((value) => <SelectItem key={value} value={value}>{CLIENT_STATUS_FILTER_LABELS[value]}</SelectItem>)}</SelectContent>
                    </Select>
                    <Select value={clientSort} onValueChange={(value: ClientListSort) => setClientSort(value)}>
                      <SelectTrigger className="w-full sm:w-52" aria-label="Sort clients"><SelectValue /></SelectTrigger>
                      <SelectContent>{(Object.keys(CLIENT_SORT_LABELS) as ClientListSort[]).map((value) => <SelectItem key={value} value={value}>{CLIENT_SORT_LABELS[value]}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                </div>
                {listNarrowed && <p className="text-xs text-muted-foreground" role="status">Showing {visibleClients.length} of {clients.length} clients. <button type="button" className="font-medium underline underline-offset-4" onClick={() => { setClientSearch(''); setStatusFilter('all') }}>Clear</button></p>}
              <div className="overflow-x-auto">
                <Table>
                  {/* Contact and host brief step aside on a phone so status and actions stay on screen. */}
                  <TableHeader><TableRow><TableHead>Name</TableHead><TableHead className="hidden md:table-cell">Contact</TableHead><TableHead className="hidden sm:table-cell">Host brief</TableHead><TableHead>Status</TableHead><TableHead className="text-right"><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader>
                  <TableBody>
                    {visibleClients.length === 0 && <TableRow><TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">No clients match. Try a different search or status.</TableCell></TableRow>}
                    {visibleClients.map((client) => {
                      const clientDetailHref = `${clientBaseHref}/clients/${encodeURIComponent(client.id)}`
                      return (
                      // The name link is the row's one keyboard stop; the row
                      // itself is a mouse convenience. Focusable rows put two
                      // stops on every client, both announcing "Open".
                      <TableRow
                        key={client.id}
                        className="group cursor-pointer focus-within:bg-muted/50"
                        onClick={() => navigate(clientDetailHref)}
                      >
                        <TableCell><Link to={clientDetailHref} onClick={(event) => event.stopPropagation()} aria-label={`Open ${client.name}`} className="inline-flex items-center gap-1.5 font-medium group-hover:text-primary group-hover:underline">{client.name}<ArrowUpRight className="h-3.5 w-3.5" /></Link>{client.website && <p className="max-w-xs truncate text-xs text-muted-foreground">{displayClientWebsite(client.website)}</p>}</TableCell>
                        <TableCell className="hidden md:table-cell"><p>{client.contact_person || '—'}</p><p className="text-xs text-muted-foreground">{client.email || 'No email'}</p></TableCell>
                        <TableCell className="hidden sm:table-cell">
                          {(() => {
                            // The client page's count: required sections approved.
                            const ready = client.host_brief ? client.host_brief.ready : client.ai_sdr_profile_ready
                            return (
                              <Badge variant="outline" className={ready ? 'gap-1.5 border-emerald-200 bg-emerald-50 text-emerald-800' : 'gap-1.5 border-amber-200 bg-amber-50 text-amber-800'}>
                                <Bot className="h-3 w-3" />
                                {ready ? 'Ready' : client.host_brief
                                  ? `${client.host_brief.approved_required} of ${client.host_brief.total_required} required`
                                  : `${client.ai_sdr_profile_completed_fields || 0} of ${client.ai_sdr_profile_total_fields || 6}`}
                              </Badge>
                            )
                          })()}
                        </TableCell>
                        <TableCell><Badge variant={client.status === 'active' ? 'default' : 'secondary'} className="capitalize">{client.status}</Badge></TableCell>
                        <TableCell className="text-right" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                          <div className="inline-flex items-center gap-1">
                            {canOpenPortals && client.email && (
                              <Button
                                size="icon"
                                variant="ghost"
                                onClick={() => void openPortal(client)}
                                aria-label={`Open ${client.name}'s portal`}
                                title="Open their portal as they see it"
                                disabled={portalOpeningId !== null}
                              >
                                {portalOpeningId === client.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}
                              </Button>
                            )}
                            {showManagementControls && (
                              <>
                              <Button
                                size="icon"
                                variant="ghost"
                                onClick={() => openEdit(client)}
                                aria-label={`Edit ${client.name}`}
                                disabled={!managementEnabled}
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              {/* Removing a client is a rare, final step: behind the menu, not beside edit on every row. */}
                              <RowMenu
                                label={`More actions for ${client.name}`}
                                disabled={!managementEnabled}
                                items={[{ label: `Remove ${client.name}`, icon: <Trash2 className="h-4 w-4" />, destructive: true, onSelect: () => setDeleting(client) }]}
                              />
                              </>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
              </div>
            )}
          </CardContent>
        </Card>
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
              <div className="space-y-2"><Label htmlFor="client-status">Status</Label><Select value={form.status} onValueChange={(value: WorkspaceClientInput['status']) => setForm({ ...form, status: value })}><SelectTrigger id="client-status"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="active">Active</SelectItem><SelectItem value="paused">Paused</SelectItem><SelectItem value="churned">Churned</SelectItem></SelectContent></Select></div>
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
          <DialogFooter><Button variant="outline" disabled={deleteMutation.isPending} onClick={() => setDeleting(null)}>Cancel</Button><Button variant="destructive" disabled={deleteMutation.isPending} onClick={() => deleting && deleteMutation.mutate(deleting)}>{deleteMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Remove client</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </WorkspaceLayout>
  )
}

export default WorkspaceClients
