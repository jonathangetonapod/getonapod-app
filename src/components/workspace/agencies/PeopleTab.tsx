import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Loader2, Search } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { TabIntro } from '@/components/workspace/agencies/InfoTip'
import { lastActiveLabel } from '@/lib/billingPortfolio'
import { formatDate } from '@/lib/dates'
import { platformWorkspaceHref } from '@/lib/workspaceRoutes'
import type { PlatformWorkspaceListState } from '@/pages/app/PlatformWorkspace'
import { listAllWorkspacePeople, type PlatformPerson } from '@/services/workspaceUsers'

const ROLE_ORDER: Record<string, number> = { owner: 0, admin: 1, member: 2 }
const ROLE_LABEL: Record<string, string> = { owner: 'Owner', admin: 'Admin', member: 'Member' }
const STATUS_LABEL: Record<string, string> = {
  active: 'Active',
  invited: 'Invited',
  provisioning: 'Setting up',
  suspended: 'Suspended',
}
const STATUS_PILL: Record<string, string> = {
  active: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  invited: 'border-blue-200 bg-blue-50 text-blue-800',
  provisioning: 'border-blue-200 bg-blue-50 text-blue-800',
  suspended: 'border-border bg-muted text-muted-foreground',
}

const ALL = 'all'

const matches = (person: PlatformPerson, needle: string) => !needle
  || person.email.toLowerCase().includes(needle)
  || (person.full_name ?? '').toLowerCase().includes(needle)
  || person.workspace_name.toLowerCase().includes(needle)

const signInText = (person: PlatformPerson) => {
  if (!person.sign_in_known) return 'Unknown'
  if (!person.user_id) return 'Not joined yet'
  return lastActiveLabel(person.last_sign_in_at)
}

/**
 * Everyone in every agency workspace, not only owners: find a person by name
 * or email and see where they belong. Read-only; each row opens that
 * workspace's platform page, where its team and owner are managed.
 */
export const PeopleTab = () => {
  const [search, setSearch] = useState('')
  const [role, setRole] = useState(ALL)
  const [status, setStatus] = useState(ALL)
  const peopleQuery = useQuery({ queryKey: ['platform', 'people'], queryFn: listAllWorkspacePeople, retry: false })

  const needle = search.trim().toLowerCase()
  const visible = useMemo(() => (peopleQuery.data ?? [])
    .filter((person) => (role === ALL || person.role === role) && (status === ALL || person.status === status) && matches(person, needle))
    .sort((left, right) => left.workspace_name.localeCompare(right.workspace_name)
      || (ROLE_ORDER[left.role] ?? 9) - (ROLE_ORDER[right.role] ?? 9)
      || (left.full_name || left.email).localeCompare(right.full_name || right.email)),
  [peopleQuery.data, role, status, needle])

  const total = peopleQuery.data?.length ?? 0
  const linkState: PlatformWorkspaceListState = { from: 'people' }

  return (
    <div className="space-y-4">
      <TabIntro info="Removed members, closed workspaces and the platform team are not listed. Last sign-in comes from the person's login account, so someone in two workspaces shows the same time in both.">
        Everyone in every agency workspace.
      </TabIntro>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative sm:max-w-xs sm:flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <Input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Name, email or workspace"
            aria-label="Search people"
            className="pl-8"
          />
        </div>
        <Select value={role} onValueChange={setRole}>
          <SelectTrigger className="sm:w-36" aria-label="Filter by role"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All roles</SelectItem>
            {Object.entries(ROLE_LABEL).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="sm:w-40" aria-label="Filter by status"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All statuses</SelectItem>
            {Object.entries(STATUS_LABEL).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {peopleQuery.isLoading ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading people…</p>
      ) : peopleQuery.isError ? (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground" role="alert">People could not be loaded. Refresh to try again.</p>
      ) : visible.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          {total === 0 ? 'No one has joined an agency workspace yet.' : 'No one matches these filters.'}
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {visible.length === total ? `${total} ${total === 1 ? 'person' : 'people'}` : `${visible.length} of ${total} people`}
          </p>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Person</TableHead>
                  <TableHead>Workspace</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead>Last sign-in</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((person) => (
                  <TableRow key={person.membership_id}>
                    <TableCell>
                      <p className="font-medium">{person.full_name || person.email}</p>
                      {person.full_name && <p className="text-xs text-muted-foreground">{person.email}</p>}
                    </TableCell>
                    <TableCell>
                      <Link to={platformWorkspaceHref(person.workspace_id)} state={linkState} className="font-medium hover:underline">
                        {person.workspace_name || 'Untitled workspace'}
                      </Link>
                      {person.workspace_status === 'suspended' && <p className="text-xs text-muted-foreground">Workspace suspended</p>}
                    </TableCell>
                    <TableCell>{ROLE_LABEL[person.role] ?? person.role}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className={STATUS_PILL[person.status]}>{STATUS_LABEL[person.status] ?? person.status}</Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-sm tabular-nums">
                      {person.accepted_at
                        ? formatDate(person.accepted_at)
                        : <span className="text-muted-foreground">Invited {formatDate(person.invited_at)}</span>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-sm">{signInText(person)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  )
}
