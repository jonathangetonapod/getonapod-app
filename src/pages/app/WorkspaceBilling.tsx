import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Loader2, RefreshCw } from 'lucide-react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { AiProviderPanel } from '@/components/workspace/billing/AiProviderPanel'
import { BillingFaq } from '@/components/workspace/billing/BillingFaq'
import { PaymentsCard, PlanCard } from '@/components/workspace/billing/BillingOverviewCards'
import { BillingProviders } from '@/components/workspace/billing/BillingProviders'
import { BillingStripePanels, type StripeIntent, type StripePanel } from '@/components/workspace/billing/BillingStripePanels'
import { useAiConnection } from '@/components/workspace/billing/useAiConnection'
import '@/components/workspace/billing/billing.css'
import { LegacyCreditReview } from '@/components/workspace/LegacyCreditReview'
import { WorkspaceLayout } from '@/components/workspace/WorkspaceLayout'
import { useAuth } from '@/contexts/AuthContext'
import { billingView } from '@/lib/billingView'
import { createWorkspaceBillingPortal, createWorkspaceSubscriptionCheckout, getWorkspaceSubscriptionOverview } from '@/services/workspaceStaff'

export default function WorkspaceBilling() {
  const { canManageWorkspaceStaff, isPlatformAdmin, workspace } = useAuth()
  const canManage = Boolean(canManageWorkspaceStaff || isPlatformAdmin)
  if (!canManage) return <Navigate to="/app/clients" replace />
  return (
    <WorkspaceLayout variant="directory" hidePageName>
      {/* Keyed by workspace: an open panel, a typed key and a test result
          belong to one workspace and are dropped when it changes. */}
      <BillingPage key={workspace?.id ?? ''} />
    </WorkspaceLayout>
  )
}

const BillingPage = () => {
  const { isPlatformAdmin, workspace, membership } = useAuth()
  const workspaceId = workspace?.id ?? ''
  const workspaceName = workspace?.name ?? ''
  const keyOwner = Boolean(membership?.role === 'owner' || isPlatformAdmin)
  const [params, setParams] = useSearchParams()
  const [panel, setPanel] = useState<StripePanel | 'ai' | null>(null)
  const [opening, setOpening] = useState<StripeIntent | null>(null)
  const [checkingUntil, setCheckingUntil] = useState<number | null>(null)
  const [confirmationPending, setConfirmationPending] = useState(false)
  const [checkoutCancelled, setCheckoutCancelled] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const overviewQuery = useQuery({
    queryKey: ['workspace-subscription-overview', workspaceId],
    queryFn: () => getWorkspaceSubscriptionOverview(workspaceId),
    enabled: Boolean(workspaceId),
    retry: false,
    staleTime: 0,
    refetchInterval: checkingUntil ? 3_000 : false,
  })
  const billing = overviewQuery.data
  const connection = useAiConnection(workspaceId, keyOwner)

  useEffect(() => {
    if (!workspaceId) return
    if (params.get('plan') === 'updated') {
      setCheckingUntil(Date.now() + 60_000)
      setConfirmationPending(true)
      void overviewQuery.refetch()
    }
    if (params.get('plan') === 'cancelled') setCheckoutCancelled(true)
    if (params.has('plan') || params.has('checkout')) {
      const next = new URLSearchParams(params)
      next.delete('plan')
      next.delete('checkout')
      setParams(next, { replace: true })
    }
    // A return URL starts verification; it never marks a subscription paid.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, workspaceId])

  useEffect(() => {
    if (confirmationPending && billing?.has_subscription && billing.billing_status === 'active') {
      setCheckingUntil(null)
      setConfirmationPending(false)
      return
    }
    if (!checkingUntil) return
    const timeout = window.setTimeout(() => setCheckingUntil(null), Math.max(0, checkingUntil - Date.now()))
    return () => window.clearTimeout(timeout)
  }, [checkingUntil, confirmationPending, billing])

  // Cards, invoices and cancellation all live in Stripe: this only asks the
  // server for a link to the right place and sends the browser there.
  const openStripe = async (intent: StripeIntent) => {
    if (opening) return
    setOpening(intent)
    try {
      const url = intent !== 'plan' || billing?.has_subscription
        ? await createWorkspaceBillingPortal(workspaceId)
        : await createWorkspaceSubscriptionCheckout(workspaceId, 'standard')
      window.location.assign(url)
    } catch (error) {
      if ((error as { code?: string })?.code === 'SUBSCRIPTION_EXISTS') {
        try {
          window.location.assign(await createWorkspaceBillingPortal(workspaceId))
        } catch (portalError) {
          toast.error(portalError instanceof Error ? portalError.message : 'Could not open billing. Please try again.')
        }
      } else {
        toast.error(error instanceof Error ? error.message : 'Could not open billing. Please try again.')
      }
    } finally {
      setOpening(null)
    }
  }

  const refresh = async () => {
    if (refreshing) return
    setRefreshing(true)
    try {
      const [overview, keys] = await Promise.all([
        overviewQuery.refetch(),
        keyOwner ? connection.keysQuery.refetch() : Promise.resolve(null),
      ])
      if (overview.isError || keys?.isError) toast.error('Billing could not be refreshed. Try again in a moment.')
      else toast.success('Billing is up to date.', { id: 'billing-refreshed', duration: 2000 })
    } finally {
      setRefreshing(false)
    }
  }

  const view = billing ? billingView(billing, { houseWorkspace: workspace?.is_default === true }) : null
  const startBlocked = opening !== null || confirmationPending
  const fetching = refreshing || overviewQuery.isFetching

  return (
    <div className="bill">
      <div className="bill-title">
        <h1>Billing</h1>
        <button type="button" className="bill-btn bill-outline" disabled={fetching} onClick={() => void refresh()}>
          <RefreshCw className={fetching ? 'bill-spin' : undefined} width={16} height={16} strokeWidth={1.75} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {overviewQuery.isLoading ? (
        <div role="status" aria-label="Loading your billing details">
          <div className="bill-summary">
            <div className="bill-skeleton" style={{ height: 218 }} />
            <div className="bill-skeleton" style={{ height: 218 }} />
          </div>
          <div className="bill-skeleton" style={{ height: 240, marginTop: 'var(--bill-gap)' }} />
        </div>
      ) : !view ? (
        // An unknown billing state is never shown as a plan, least of all a free one.
        <div className="bill-card bill-failed" role="alert">
          <h2>We couldn’t load your billing details.</h2>
          <p>Try again to see your subscription and payment options.</p>
          <button type="button" className="bill-btn bill-outline" disabled={overviewQuery.isFetching} onClick={() => void overviewQuery.refetch()}>Try again</button>
        </div>
      ) : (
        <>
          <div className="bill-notices">
            {overviewQuery.isError && (
              <div className="bill-block" role="status">These details may be out of date: the last refresh failed. Press Refresh to try again.</div>
            )}
            {checkoutCancelled && !confirmationPending && (
              <div className="bill-block bill-spread" role="status">
                <p>Checkout wasn’t completed. You can return to it whenever you’re ready.</p>
                <button type="button" className="bill-btn bill-outline" onClick={() => setCheckoutCancelled(false)}>Dismiss</button>
              </div>
            )}
            {confirmationPending && (
              <div className="bill-block bill-info bill-note" role="status">
                {checkingUntil && <Loader2 className="bill-spin" width={17} height={17} aria-hidden="true" />}
                <div>{checkingUntil ? 'Checking your subscription with Stripe…' : 'Your subscription is not confirmed yet. Refresh to check again. If you received a receipt, contact support before starting another checkout.'}</div>
              </div>
            )}
            {view.notice && (
              <div className="bill-block bill-warning bill-spread" role="alert">
                <div><b>{view.notice.title}</b><p>{view.notice.body}</p></div>
                {view.notice.action === 'payment' && (
                  <button type="button" className="bill-btn bill-outline" disabled={opening !== null} onClick={() => void openStripe('payment')}>
                    Update payment method
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="bill-summary">
            <PlanCard
              view={view}
              startBusy={opening === 'plan'}
              startDisabled={startBlocked || !view.price}
              onDetails={() => setPanel('plan')}
              onStart={() => void openStripe('plan')}
            />
            <PaymentsCard view={view} onPayment={() => setPanel('payment')} onInvoices={() => setPanel('invoices')} />
          </div>

          <BillingProviders
            keyOwner={keyOwner}
            connection={connection}
            campaignsHref="/app/client-campaigns"
            onManage={() => setPanel('ai')}
          />

          <BillingFaq />
          <div className="bill-legacy"><LegacyCreditReview key={workspaceId} workspaceId={workspaceId} /></div>

          {panel === 'ai' ? (
            <AiProviderPanel workspaceId={workspaceId} workspaceName={workspaceName} connection={connection} onClose={() => setPanel(null)} />
          ) : panel && (
            <BillingStripePanels
              panel={panel}
              view={view}
              workspaceName={workspaceName}
              opening={opening}
              startBlocked={startBlocked}
              onOpenStripe={(intent) => void openStripe(intent)}
              onShow={setPanel}
              onClose={() => setPanel(null)}
            />
          )}
        </>
      )}
    </div>
  )
}
