import { Link } from 'react-router-dom'
import { Settings2 } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDate } from '@/lib/dates'
import type { WorkspaceStaffMember } from '@/services/workspaceStaff'

interface PlatformWorkspaceTeamProps {
  members: WorkspaceStaffMember[]
  /** The workspace's own Team & access page, where changes are made. */
  manageHref: string
}

const ROLE_ORDER = { owner: 0, admin: 1, member: 2 } as const
const STATUS_LABEL: Record<string, string> = {
  active: 'Active',
  invited: 'Invited',
  provisioning: 'Setting up',
  suspended: 'Suspended',
  revoked: 'Removed',
}

const titleCase = (value: string) => value.charAt(0).toUpperCase() + value.slice(1)

/**
 * Everyone in the workspace, not only its owner. Read-only here: inviting,
 * role changes and removals happen on the workspace's own Team & access page,
 * which already enforces who may do what.
 */
export const PlatformWorkspaceTeam = ({ members, manageHref }: PlatformWorkspaceTeamProps) => {
  const visible = members
    .filter((member) => member.status !== 'revoked')
    .sort((left, right) => (ROLE_ORDER[left.role] ?? 9) - (ROLE_ORDER[right.role] ?? 9)
      || (left.full_name || left.email).localeCompare(right.full_name || right.email))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {visible.length} {visible.length === 1 ? 'person' : 'people'} in this workspace.
        </p>
        <Button asChild size="sm" variant="outline">
          <Link to={manageHref}><Settings2 className="mr-2 h-4 w-4" />Manage team</Link>
        </Button>
      </div>
      {visible.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">No one has joined this workspace yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Person</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Joined</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((member) => (
                <TableRow key={member.id}>
                  <TableCell>
                    <p className="font-medium">{member.full_name || member.email}</p>
                    {member.full_name && <p className="text-xs text-muted-foreground">{member.email}</p>}
                  </TableCell>
                  <TableCell>{titleCase(member.role)}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{STATUS_LABEL[member.status] ?? titleCase(member.status)}</Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm tabular-nums">
                    {member.accepted_at
                      ? formatDate(member.accepted_at)
                      : <span className="text-muted-foreground">Invited {formatDate(member.invited_at)}</span>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}
