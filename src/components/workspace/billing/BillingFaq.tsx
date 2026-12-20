import { ChevronDown } from 'lucide-react'

const ITEMS: Array<[string, string]> = [
  [
    'What does my workspace plan cover?',
    'Your plan covers access for your whole team and your clients, unlimited clients and the shared podcast catalog. The platform manages podcast data, search and contact enrichment. There are no per-seat charges or app credit top-ups.',
  ],
  [
    'Who pays for AI and email sending?',
    'Your selected AI provider bills AI usage and your sending platform bills sending, both through your agency’s own accounts. Check each account for its usage and invoices.',
  ],
  [
    'What happens if I cancel a paid plan?',
    'You manage cancellation in Stripe, and workspace access continues until the paid period ends. Cancelling does not close your AI provider or sending platform accounts or pause campaigns already running there. Manage those campaigns directly on the platform and contact support about platform-managed mailboxes or domains.',
  ],
  [
    'Where are my previously purchased credits?',
    'If you purchased credits before this change, your transaction history is retained. Contact support to reconcile any remaining purchased balance.',
  ],
]

/** The longer explanations, folded away so the first screen stays for routine work. */
export const BillingFaq = () => (
  <section className="bill-faq" aria-labelledby="bill-faq-heading">
    <h2 id="bill-faq-heading">How billing works</h2>
    {ITEMS.map(([question, answer]) => (
      <details key={question}>
        <summary>{question}<ChevronDown width={18} height={18} strokeWidth={1.75} aria-hidden="true" /></summary>
        <p>{answer}</p>
      </details>
    ))}
  </section>
)
