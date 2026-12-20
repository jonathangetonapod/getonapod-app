import { ChevronRight, CreditCard, Loader2, Lock, Receipt, type LucideIcon } from 'lucide-react'
import type { BillingView } from '@/lib/billingView'
import { PlanWaveform, StatePill, Tile } from './BillingParts'

interface PlanCardProps {
  view: BillingView
  /** Checkout is opening, or a payment is still being confirmed. */
  startBusy: boolean
  startDisabled: boolean
  onDetails: () => void
  onStart: () => void
}

export const PlanCard = ({ view, startBusy, startDisabled, onDetails, onStart }: PlanCardProps) => {
  const canStart = !view.complimentary && !view.hasSubscription
  return (
    <section className="bill-plan" aria-labelledby="bill-plan-heading">
      <PlanWaveform />
      <div className="bill-flex">
        <h2 id="bill-plan-heading">{view.planTitle}</h2>
        <StatePill label={view.stateLabel} tone={view.stateTone} />
      </div>
      <div>
        <div className="bill-rate">
          <strong>{view.price ?? '—'}</strong>
          {view.price && <span>USD / month</span>}
        </div>
        <p>
          {view.planNote}
          {!view.price && ' Price unavailable. Your current invoice is available in Stripe.'}
        </p>
      </div>
      <div className="bill-plan-actions">
        {canStart && (
          <button type="button" className="bill-btn bill-details" disabled={startDisabled} onClick={onStart}>
            {startBusy && <Loader2 className="bill-spin" width={16} height={16} aria-hidden="true" />}
            Start subscription
          </button>
        )}
        <button type="button" className={`bill-btn ${canStart ? 'bill-quiet' : 'bill-details'}`} onClick={onDetails}>
          {view.complimentary || canStart ? 'Plan details' : 'Manage plan'}
        </button>
      </div>
    </section>
  )
}

interface PayRowProps { icon: LucideIcon; name: string; info: string; onClick: () => void }

const PayRow = ({ icon, name, info, onClick }: PayRowProps) => (
  <button type="button" className="bill-btn bill-payrow" onClick={onClick}>
    <Tile icon={icon} />
    <span><b>{name}</b><small>{info}</small></span>
    <ChevronRight width={18} height={18} strokeWidth={1.75} aria-hidden="true" />
  </button>
)

interface PaymentsCardProps {
  view: BillingView
  onPayment: () => void
  onInvoices: () => void
}

export const PaymentsCard = ({ view, onPayment, onInvoices }: PaymentsCardProps) => (
  <section className="bill-card bill-payments" aria-labelledby="bill-payments-heading">
    <div className="bill-spread">
      <h2 id="bill-payments-heading">Payments</h2>
      <span className="bill-stripe">
        <Lock width={14} height={14} strokeWidth={1.75} aria-hidden="true" />
        <span className="bill-stripe-label">Secured by</span> <b>stripe</b>
      </span>
    </div>
    <PayRow icon={CreditCard} name="Payment method" info={view.paymentMethodNote} onClick={onPayment} />
    <PayRow icon={Receipt} name="Invoices & receipts" info={view.invoicesNote} onClick={onInvoices} />
  </section>
)
