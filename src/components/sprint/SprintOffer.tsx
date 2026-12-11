import { SPRINT_CAL_URL, SPRINT_FAQ } from '@/lib/sprintContent'

export const SprintPricing = () => (
  <section className="section pricing" id="pricing">
    <div className="container">
      <div className="eyebrow orange">Investment & guarantee</div>
      <h2 className="display section-title">
        A clear price.
        <br />
        <em>A clear commitment.</em>
      </h2>
      <div className="pricing-grid">
        <div className="price-card">
          <span className="smallcaps">One-time sprint price</span>
          <div className="price-amount">$5,000</div>
          <p>
            Five recorded interviews with guests who match the profile you approve. You keep the recordings,
            show assets and follow-up kit.
          </p>
          <div className="payment">
            <span>At signing</span>
            <strong>$2,500</strong>
          </div>
          <div className="payment">
            <span>On Launch Day</span>
            <strong>$2,500</strong>
          </div>
          <a className="button" href={SPRINT_CAL_URL} rel="noopener" target="_blank">
            Book a 30-minute fit call <span className="arrow-icon">↗</span>
          </a>
        </div>
        <div className="guarantee-card">
          <span className="smallcaps">The results guarantee</span>
          <h3>
            Five booked in <em>14 days.</em>
            <br />
            Five recorded in <em>45.</em>
          </h3>
          <p>
            If we miss either milestone, we work for free until you've recorded five approved guests. Then we
            add two more on us.
          </p>
          <div className="guarantee-terms">
            The clock starts on Launch Day once your second payment clears and invites go out. Approve the
            guest list and invites within five business days, open at least six recording slots each week and
            show up for your sessions. The guarantee covers recorded conversations with approved guests, not
            closed deals.
          </div>
        </div>
      </div>
      <div className="bonus">
        <span>
          <strong>Founding bonus:</strong> Your first month of ongoing guest booking is included.
        </span>
        <span>Ongoing booking afterward: $2,000/month, if you choose to continue.</span>
      </div>
    </div>
  </section>
)

export const SprintFit = () => (
  <section className="section fit">
    <div className="container">
      <div className="eyebrow orange">Who this is for</div>
      <h2 className="display section-title">
        The right kind of <em>partner.</em>
      </h2>
      <div className="fit-grid">
        <article className="fit-card">
          <h3>It's a fit if…</h3>
          <ul>
            <li>
              You're a founder or partner at a sell-side M&A firm, business brokerage, boutique bank or
              buy-side investment firm.
            </li>
            <li>You can define a sector, geography or owner profile worth meeting.</li>
            <li>You're willing to host real conversations, not disguised sales calls.</li>
            <li>You can approve outreach promptly and open six recording slots each week.</li>
            <li>You're building relationships that may matter years from now.</li>
          </ul>
        </article>
        <article className="fit-card no">
          <h3>It's not a fit if…</h3>
          <ul>
            <li>You need a list of owners who are actively selling right now.</li>
            <li>You expect five mandates or acquisitions in 45 days.</li>
            <li>You can't make time to host and follow up with guests.</li>
            <li>You want editing, clips or social posting included.</li>
            <li>You want the interview itself to be a concealed acquisition pitch.</li>
          </ul>
        </article>
      </div>
      <p style={{ fontSize: '12px', lineHeight: '1.8', color: '#535e78', marginTop: '22px' }}>
        We take one client per niche per metro area so two clients aren't inviting the same buyers.
      </p>
    </div>
  </section>
)

export const SprintFaq = () => (
  <section className="section faq" id="faq">
    <div className="container faq-grid">
      <div>
        <div className="eyebrow orange">Before you book</div>
        <h2 className="display">
          Good
          <br />
          <em style={{ color: 'var(--orange)' }}>questions.</em>
        </h2>
        <p className="faq-aside">
          You're asking busy owners to spend time with you. You should be just as selective about the people
          you're inviting and the way the invitation is presented.
        </p>
      </div>
      <div className="faq-list">
        {SPRINT_FAQ.map((item) => (
          <details key={item.q}>
            <summary>{item.q}</summary>
            <p>{item.a}</p>
          </details>
        ))}
      </div>
    </div>
  </section>
)

export const SprintFinal = () => (
  <section className="section final">
    <div className="container">
      <div className="eyebrow" style={{ color: '#ffd0aa' }}>
        The next relationship starts somewhere
      </div>
      <h2>
        Which five owners <em>would you invite?</em>
      </h2>
      <p>
        Bring two or three companies you'd love to know. On a 30-minute call with Jonathan, we'll discuss the
        right owner to invite, a possible show angle and an interview question worth asking.
      </p>
      <a className="button button--light" href={SPRINT_CAL_URL} rel="noopener" target="_blank">
        Book a 30-minute fit call <span className="arrow-icon">↗</span>
      </a>
    </div>
  </section>
)
