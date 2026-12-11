import { SPRINT_INCLUDED, SPRINT_STEPS } from '@/lib/sprintContent'

/** Sections 6 and 7: how the sprint runs and what it includes. */
export const SprintHow = () => (
  <section className="section" id="how" aria-labelledby="how-title">
    <div className="wrap">
      <p className="eyebrow">How it works</p>
      <h2 id="how-title">Five steps. You approve every one.</h2>
      <ol className="steps">
        {SPRINT_STEPS.map((step, index) => (
          <li key={step.title} className="step">
            <span className="numeral" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
            <h3>{step.title}</h3>
            <p>{step.body}</p>
          </li>
        ))}
      </ol>
    </div>
  </section>
)

export const SprintIncluded = () => (
  <section className="section section-tint" id="included" aria-labelledby="included-title">
    <div className="wrap split">
      <div>
        <p className="eyebrow">What’s included</p>
        <h2 id="included-title">Everything to get you recording.</h2>
      </div>
      <ul className="included">
        {SPRINT_INCLUDED.map((row) => (
          <li key={row.item}><strong>{row.item}</strong><span>{row.detail}</span></li>
        ))}
      </ul>
    </div>
  </section>
)
