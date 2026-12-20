import { knownDate } from '@/lib/billingActivity'
import { planLabel, subscriptionStatusView } from '@/lib/subscriptionStatus'
import { formatMonthlyCents } from '@/lib/workspacePrice'
import type { WorkspaceSubscriptionOverview } from '@/services/workspaceStaff'

export type BillingTone = 'ok' | 'bad' | 'muted'

export interface BillingNotice {
  title: string
  body: string
  /**
   * Whether the notice carries the payment-recovery button. Starting a plan
   * needs none: the plan card right below already offers it.
   */
  action: 'payment' | null
}

/** Everything the Billing page says about a workspace's plan, from the server's answer. */
export interface BillingView {
  /** The house workspace or a comped one: no charge, no subscription to manage. */
  complimentary: boolean
  houseWorkspace: boolean
  hasSubscription: boolean
  /** A Stripe customer exists, so there may be receipts even without a subscription. */
  hasStripeRecords: boolean
  pastDue: boolean
  cancelling: boolean
  planTitle: string
  stateLabel: string
  stateTone: BillingTone
  /** "$99", or null when Stripe's price for this subscriber is not known. */
  price: string | null
  planNote: string
  periodEnd: string | null
  paymentMethodNote: string
  invoicesNote: string
  notice: BillingNotice | null
}

const BAD_STATUSES = ['past_due', 'suspended', 'paused', 'canceled', 'cancelled']

const shortDate = (value: string | null | undefined): string | null => (
  value && Number.isFinite(Date.parse(value))
    ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(value))
    : null
)

export function billingView(
  billing: WorkspaceSubscriptionOverview,
  options: { houseWorkspace: boolean; now?: number },
): BillingView {
  // The house workspace never needs a subscription: the access check in the
  // database exempts is_default, and the setup checklist says so too.
  const { houseWorkspace } = options
  const now = options.now ?? Date.now()
  const status = billing.billing_status
  const complimentary = houseWorkspace || status === 'comped'
  const hasSubscription = billing.has_subscription === true
  const hasStripeRecords = hasSubscription || billing.has_billing_customer === true
  const pastDue = !complimentary && status === 'past_due'
  const cancelling = !complimentary && hasSubscription && billing.cancel_at_period_end === true
  const periodEnd = knownDate(billing.current_period_end)
  const trialEnd = knownDate(billing.trial_ends_at)
  const trialExpired = !complimentary && status === 'trialing' && Boolean(billing.trial_ends_at)
    && Date.parse(billing.trial_ends_at!) <= now

  // Do not substitute today's catalog price for an unavailable legacy price.
  const cents = complimentary ? 0 : hasSubscription ? billing.subscription_price_cents : billing.plan_base_price_cents
  const price = typeof cents === 'number' ? formatMonthlyCents(cents) : null

  const statusView = subscriptionStatusView(status)
  const stateLabel = complimentary ? 'Active'
    : cancelling ? `Ends ${shortDate(billing.current_period_end) ?? 'soon'}`
    : trialExpired ? 'Trial ended'
    : statusView.label.charAt(0).toUpperCase() + statusView.label.slice(1)
  const stateTone: BillingTone = complimentary || (status === 'active' && !cancelling) ? 'ok'
    : cancelling || trialExpired || BAD_STATUSES.includes(status) ? 'bad'
    : 'muted'

  const planNote = complimentary ? 'No subscription required.'
    : cancelling ? `Access ends ${periodEnd ?? 'at the end of your billing period'}. It will not renew.`
    : pastDue && hasSubscription ? 'Payment needs attention.'
    : hasSubscription ? periodEnd ? `Renews ${periodEnd}.` : 'See Stripe for your next invoice and renewal date.'
    : trialEnd ? `Trial ${trialExpired ? 'ended' : 'ends'} ${trialEnd}.`
    : 'Complete checkout to activate your subscription.'

  const notice: BillingNotice | null = complimentary ? null
    : trialExpired ? { title: 'Your trial has ended', body: 'Start your subscription to continue workspace operations.', action: null }
    : pastDue ? {
        title: 'Payment failed',
        body: 'Your last workspace payment did not go through. Update your payment method in Stripe to keep the workspace open.',
        action: hasStripeRecords ? 'payment' : null,
      }
    : status === 'suspended' ? hasStripeRecords
      ? { title: 'Your subscription is inactive', body: 'Start a plan to resume workspace operations.', action: null }
      : { title: 'Start your subscription to open your workspace', body: 'Everything unlocks as soon as Stripe confirms the payment.', action: null }
    : null

  return {
    complimentary,
    houseWorkspace,
    hasSubscription,
    hasStripeRecords,
    pastDue,
    cancelling,
    planTitle: complimentary ? 'Complimentary plan' : `${planLabel(billing.plan_key)} plan`,
    stateLabel,
    stateTone,
    price,
    planNote,
    periodEnd,
    paymentMethodNote: complimentary && !hasStripeRecords ? 'No card required'
      : hasStripeRecords ? 'Managed securely in Stripe'
      : 'Added when you start your subscription',
    invoicesNote: pastDue && hasStripeRecords ? 'A payment needs attention'
      : hasStripeRecords ? 'View billing history'
      : 'No invoices yet',
    notice,
  }
}
