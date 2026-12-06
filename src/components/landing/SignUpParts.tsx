/*
 * The pieces only the sign-up page has: where you are in the three steps, and
 * the panel saying what the $99 buys.
 *
 * The plan lines repeat /platform's PLANS (src/pages/AgencyLanding.tsx), which
 * take their price from billing_plans. If the price changes there, change it
 * here too; /app/platform/billing is the source of truth.
 */

const STEPS = ['Your details', 'Confirm email', 'Payment'] as const

interface SignUpStepsProps {
  /** 1-based: 1 on the form, 2 on "check your email". */
  current: 1 | 2 | 3
}

export const SignUpSteps = ({ current }: SignUpStepsProps) => (
  <ol className="gp-steps" aria-label={`Step ${current} of ${STEPS.length}`}>
    {STEPS.map((label, index) => {
      const step = index + 1
      const state = step < current ? 'done' : step === current ? 'current' : 'todo'
      return (
        <li key={label} className={`gp-step gp-step-${state}`} aria-current={state === 'current' ? 'step' : undefined}>
          <span className="gp-step-bar" aria-hidden="true" />
          <span className="gp-step-label">{label}</span>
        </li>
      )
    })}
  </ol>
)

const INCLUDED = [
  'Unlimited clients and team members',
  'Podcast discovery and shortlists',
  'Research, pitches and campaigns',
  'Client portals on your own domain, with your logo',
  'Sends through your Instantly, Email Bison or ReachInbox account',
]

const HOW = [
  { title: 'Tell us who you are', body: 'Your name, your agency and your work email.' },
  { title: 'Confirm your email', body: 'Open the link we send and choose a password.' },
  { title: 'Start your subscription', body: 'Pay through Stripe and your workspace opens.' },
]

const Check = () => (
  <svg className="gp-plan-check" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

export const SignUpPlanPanel = () => (
  <div className="gp-signup-panel">
    <p className="gp-eyebrow gp-eyebrow-onband">Workspace plan</p>
    <p className="gp-signup-price">
      $99<span> / month</span>
    </p>
    <p className="gp-signup-who">One subscription for your whole agency. Cancel from Billing at any time.</p>

    <ul className="gp-signup-included">
      {INCLUDED.map((line) => (
        <li key={line}><Check />{line}</li>
      ))}
    </ul>

    <h2 className="gp-signup-how-head">How it works</h2>
    <ol className="gp-signup-how">
      {HOW.map((step) => (
        <li key={step.title}>
          <strong>{step.title}</strong>
          <span>{step.body}</span>
        </li>
      ))}
    </ol>

    <p className="gp-signup-fine">Your AI and sending providers bill their own usage separately.</p>
  </div>
)
