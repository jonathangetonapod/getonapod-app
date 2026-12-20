import { CalendarDays, Check, CircleAlert, CreditCard, ExternalLink, FileText, Loader2, Lock, Receipt, UsersRound } from 'lucide-react'
import type { BillingView } from '@/lib/billingView'
import { BillingPanel } from './BillingPanel'
import { Note, StatePill, Tile } from './BillingParts'

export type StripePanel = 'plan' | 'payment' | 'invoices'
/** What Stripe is asked to open: the portal for a subscriber, Checkout to start a plan. */
export type StripeIntent = 'plan' | 'payment' | 'invoices'

const FEATURES = [
  'Unlimited clients',
  'Unlimited team members',
  'Shared podcast catalog',
  'Podcast search and contact enrichment',
  'Claude, OpenAI or OpenRouter for AI',
]

const STRIPE_FOOTNOTE = 'Cards, invoices and cancellation are handled by Stripe.'

interface StripePanelsProps {
  panel: StripePanel
  view: BillingView
  workspaceName: string
  /** The Stripe destination being opened right now, if any. */
  opening: StripeIntent | null
  /** A returned Checkout is still being confirmed, so a second one must not start. */
  startBlocked: boolean
  onOpenStripe: (intent: StripeIntent) => void
  onShow: (panel: StripePanel) => void
  onClose: () => void
}

interface StripeButtonProps {
  label: string
  intent: StripeIntent
  opening: StripeIntent | null
  disabled?: boolean
  primary?: boolean
  onOpenStripe: (intent: StripeIntent) => void
}

const StripeButton = ({ label, intent, opening, disabled, primary, onOpenStripe }: StripeButtonProps) => (
  <button
    type="button"
    className={`bill-btn ${primary ? 'bill-primary' : 'bill-outline'}`}
    disabled={opening !== null || disabled}
    onClick={() => onOpenStripe(intent)}
  >
    {opening === intent
      ? <Loader2 className="bill-spin" width={15} height={15} aria-hidden="true" />
      : <ExternalLink width={15} height={15} strokeWidth={1.75} aria-hidden="true" />}
    {label}
  </button>
)

export const BillingStripePanels = ({ panel, view, workspaceName, opening, startBlocked, onOpenStripe, onShow, onClose }: StripePanelsProps) => {
  const shared = { workspaceName, onClose, footnote: STRIPE_FOOTNOTE }
  const stripe = { opening, onOpenStripe }

  if (panel === 'plan') {
    return (
      <BillingPanel {...shared} title="Workspace plan" description="What the plan includes and how to manage the subscription.">
        <div className="bill-block">
          <div className="bill-spread"><b>{view.planTitle}</b><StatePill label={view.stateLabel} tone={view.stateTone} /></div>
          <div className="bill-mini-price">{view.price ?? '—'}{view.price && <small>USD / month</small>}</div>
          <p>{view.planNote}</p>
        </div>
        <div>
          <h3>What’s included</h3>
          {FEATURES.map((feature) => (
            <div key={feature} className="bill-feature"><Check width={17} height={17} aria-hidden="true" />{feature}</div>
          ))}
        </div>
        <Note icon={UsersRound}>One flat fee covers the entire workspace: no per-seat charges or app credit top-ups. Your AI provider and sending platform charge your accounts separately.</Note>
        {view.complimentary ? (
          <p>{view.houseWorkspace ? 'This is the house workspace. It never needs a subscription.' : 'This workspace has complimentary access. You don’t need a card or a subscription.'}</p>
        ) : view.pastDue && view.hasSubscription ? (
          <div className="bill-stack bill-divided">
            <div><h3>Payment needs attention</h3><p>Update your payment method in Stripe to keep the workspace open.</p></div>
            <StripeButton {...stripe} primary label="Update payment method" intent="payment" />
          </div>
        ) : view.hasSubscription ? (
          <div className="bill-stack bill-divided">
            <div>
              <h3>{view.cancelling ? 'Cancellation scheduled' : 'Subscription settings'}</h3>
              <p>
                {view.cancelling
                  ? `Your team has access through ${view.periodEnd ?? 'the end of this billing period'}. To keep the subscription, renew it in Stripe before then.`
                  : 'Change or cancel the subscription in Stripe. Access continues until the paid period ends.'}
                {' '}Campaigns already running on your sending platform, and recurring mailbox or domain charges, continue until you stop them with those providers.
              </p>
            </div>
            <StripeButton {...stripe} label="Manage subscription" intent="plan" />
          </div>
        ) : (
          <div className="bill-stack bill-divided">
            <div><h3>Start your subscription</h3><p>Checkout opens in Stripe. Everything unlocks as soon as Stripe confirms the payment.</p></div>
            <StripeButton {...stripe} primary label="Start subscription" intent="plan" disabled={startBlocked || !view.price} />
          </div>
        )}
      </BillingPanel>
    )
  }

  if (panel === 'payment') {
    if (!view.hasStripeRecords) {
      return (
        <BillingPanel {...shared} title="Payment method" description="The card this workspace pays with.">
          <div className="bill-empty">
            <Tile icon={CreditCard} size={24} />
            <h3>{view.complimentary ? 'No card required' : 'No card on file yet'}</h3>
            <p>{view.complimentary ? 'Your complimentary plan does not renew or charge a payment method.' : 'You add a card in Stripe Checkout when you start your subscription.'}</p>
          </div>
          <Note icon={Lock}>AI and sending charges are managed in the accounts you hold with those providers.</Note>
          {!view.complimentary && <StripeButton {...stripe} primary label="Start subscription" intent="plan" disabled={startBlocked || !view.price} />}
        </BillingPanel>
      )
    }
    return (
      <BillingPanel {...shared} title="Payment settings" description="Where to update the card and billing details.">
        <Note icon={Lock}>Stripe stores your card and billing details. This page never sees or keeps a card number.</Note>
        {view.pastDue ? (
          <Note icon={CircleAlert} tone="warning"><b>Payment failed</b><p>Update your card in Stripe to settle the outstanding invoice.</p></Note>
        ) : !view.complimentary && (
          <Note icon={CalendarDays}>
            {view.cancelling ? `Your plan ends ${view.periodEnd ?? 'at the end of this billing period'}. Updating a payment method does not restart it.`
              : view.hasSubscription ? view.price
                ? `Your next workspace payment is ${view.price} USD${view.periodEnd ? ` on ${view.periodEnd}` : ''}.`
                : 'See Stripe for your next invoice and renewal date.'
              : 'There is no active subscription, so nothing is due.'}
          </Note>
        )}
        <StripeButton {...stripe} primary label={view.pastDue ? 'Update payment method' : 'Open payment settings'} intent="payment" />
        <button type="button" className="bill-btn bill-outline" onClick={() => onShow('invoices')}>View invoices & receipts</button>
      </BillingPanel>
    )
  }

  if (!view.hasStripeRecords) {
    return (
      <BillingPanel {...shared} title="Invoices & receipts" description="This workspace’s billing history.">
        <div className="bill-empty">
          <Tile icon={Receipt} size={24} />
          <h3>No workspace invoices yet</h3>
          <p>{view.complimentary ? 'Your complimentary plan has no recurring charge.' : 'Your first invoice appears once you start your subscription.'}</p>
        </div>
        <Note icon={FileText}>Find AI usage and email sending receipts in your provider accounts.</Note>
      </BillingPanel>
    )
  }
  return (
    <BillingPanel {...shared} title="Invoices & receipts" description="Where to view and download this workspace’s invoices.">
      <p>Every workspace invoice and receipt is kept in Stripe, where you can view and download the original documents.</p>
      {view.pastDue && <Note icon={CircleAlert} tone="warning"><b>A payment needs attention</b><p>The unpaid invoice is listed in your billing history.</p></Note>}
      <StripeButton {...stripe} primary label="View invoices" intent="invoices" />
      <Note icon={FileText}>Provider charges appear on separate invoices from your AI and sending platforms.</Note>
      {view.pastDue && <button type="button" className="bill-btn bill-outline" onClick={() => onShow('payment')}>Review payment settings</button>}
    </BillingPanel>
  )
}
