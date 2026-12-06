import { Navigate, useLocation, useParams } from 'react-router-dom'

import { platformBillingWorkspaceHref } from '@/lib/workspaceRoutes'

/**
 * The old address of one workspace's billing page. Billing is now a tab of the
 * workspace's platform page; links and bookmarks to this one land there.
 */
const PlatformBillingWorkspace = () => {
  const { workspaceId = '' } = useParams()
  const location = useLocation()
  return <Navigate to={platformBillingWorkspaceHref(workspaceId)} replace state={location.state} />
}

export default PlatformBillingWorkspace
