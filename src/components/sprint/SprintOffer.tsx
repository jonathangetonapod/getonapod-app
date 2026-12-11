import { SPRINT_CAL_URL, SPRINT_FAQ, SPRINT_FIT, SPRINT_MATH } from '@/lib/sprintContent'

/** Section 11: plain arithmetic on one deal. */
export const SprintMath = () => (
  <section className="section section-tint" id="math" aria-labelledby="math-title">
    <div className="wrap">
      <p className="eyebrow">Deal math</p>
      <h2 id="math-title">One deal covers it many times over.</h2>
      <div className="math">
        {SPRINT_MATH.map((item) => (
          <article key={item.side} className="math-card">
            <h3>{item.side}</h3>
            <dl>
              {item.steps.map((step) => (
                <div key={step.label}><dt>{step.label}</dt><dd>{step.value}</dd></div>
              ))}
            </dl>
            <p className="math-result">{item.result}</p>
          </article>
        ))}
      </div>
      <p className="note">Example figures only. Use your own deal size and fee. This is arithmetic, not a forecast: we guarantee recorded interviews, not mandates, acquisitions or fees.</p>
    </div>
  </section>
)

/** Section 12: price, payment split and guarantee, word for word as before. */
export const SprintPricing = () => (
  <section className="section" id="pricing" aria-labelledby="pricing-title">
    <div className="wrap offer">
      <div className="price-card">
        <p className="eyebrow">One-time sprint price</p>
        <p className="price">$5,000</p>
        <p className="price-scope">Five recorded interviews with guests who match the profile you approve. You keep the recordings, show assets and follow-up kit.</p>
        <div className="payment"><span>At signing</span><strong>$2,500</strong></div>
        <div className="payment"><span>On Launch Day</span><strong>$2,500</strong></div>
        <a className="button" href={SPRINT_CAL_URL}>Book a 30-minute fit call</a>
      </div>
      <div className="guarantee">
        <p className="eyebrow">The results guarantee</p>
        <h2 id="pricing-title">Five booked in 14 days. Five recorded in 45.</h2>
        <p className="promise">If we miss either milestone, we work for free until you’ve recorded five approved guests. Then we add two more on us.</p>
        <p className="terms">The clock starts on Launch Day once your second payment clears and invites go out. Approve the guest list and invites within five business days, open at least six recording slots each week and show up for your sessions. The guarantee covers recorded conversations with approved guests, not closed deals.</p>
        <p className="founding"><strong>Founding bonus.</strong> Your first month of ongoing guest booking is included.</p>
      </div>
    </div>
  </section>
)

/** Section 13: who this is and is not for. */
export const SprintFit = () => (
  <section className="section" id="fit" aria-labelledby="fit-title">
    <div className="wrap">
      <p className="eyebrow">Fit</p>
      <h2 id="fit-title">Who this is for.</h2>
      <div className="fit">
        <div className="fit-col fit-yes">
          <h3>A good fit</h3>
          <ul>{SPRINT_FIT.yes.map((item) => <li key={item}>{item}</li>)}</ul>
        </div>
        <div className="fit-col fit-no">
          <h3>Not a fit</h3>
          <ul>{SPRINT_FIT.no.map((item) => <li key={item}>{item}</li>)}</ul>
        </div>
      </div>
      <p className="note">{SPRINT_FIT.territory}</p>
    </div>
  </section>
)

/** Section 14: the questions partners ask. */
export const SprintFaq = () => (
  <section className="section section-tint" id="faq" aria-labelledby="faq-title">
    <div className="wrap split">
      <div>
        <p className="eyebrow">Questions</p>
        <h2 id="faq-title">Before you book.</h2>
      </div>
      <div className="questions">
        {SPRINT_FAQ.map((item) => (
          <details key={item.q}>
            <summary>{item.q}</summary>
            <p>{item.a}{item.link ? <> <a href={item.link.href}>{item.link.label}</a></> : null}</p>
          </details>
        ))}
      </div>
    </div>
  </section>
)
