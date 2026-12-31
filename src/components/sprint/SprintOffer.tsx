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
          <span className="smallcaps">One-time GTM sprint price</span>
          <div className="price-amount">$10,000</div>
          <p>
            Launch your podcast GTM channel with five recorded interviews that match your approved target profile. You keep the recordings,
            show assets and follow-up kit.
          </p>
          <div className="payment">
            <span>At signing</span>
            <strong>$5,000</strong>
          </div>
          <div className="payment">
            <span>When ready to launch</span>
            <strong>$5,000</strong>
          </div>
          <a className="button" href={SPRINT_CAL_URL} rel="noopener" target="_blank">
            Book a 30-minute fit call <span className="arrow-icon">↗</span>
          </a>
        </div>
        <div className="guarantee-card">
          <span className="smallcaps">Your first five, guaranteed</span>
          <h3>
            Five ideal prospects booked.
            <br />
            <em>Or your money back.</em>
          </h3>
          <p>
            If we don’t book five podcast interviews with prospects who match your approved criteria within
            one year of launch, you get your full $10,000 back.
          </p>
          <div className="guarantee-terms">
            Prospects must match the criteria we agree on before outreach. The one-year period starts on
            Launch Day, when your second payment clears and invitations go out. The guarantee covers
            interview bookings, not sales. Full eligibility, client responsibilities and the refund process
            will be agreed in your service agreement before signing.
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
              You're a B2B founder or GTM leader with an offer to sell and a clear target-account profile.
            </li>
            <li>Your buyers are hard to reach through cold email or paid ads.</li>
            <li>You're willing to host real conversations, not disguised sales calls.</li>
            <li>You can approve outreach promptly and open six recording slots each week.</li>
            <li>Your sales team can follow up, qualify opportunities and track results.</li>
          </ul>
        </article>
        <article className="fit-card no">
          <h3>It's not a fit if…</h3>
          <ul>
            <li>You need guests who have already agreed to evaluate or buy your product.</li>
            <li>You expect five customers or proof of product-market fit in 45 days.</li>
            <li>You can't make time to host and follow up with guests.</li>
            <li>You want editing, clips or social posting included.</li>
            <li>You want the interview itself to be a concealed sales pitch.</li>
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
          You're asking busy decision-makers to spend time with you. You should be just as selective about the people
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
        Which accounts <em>do you want to reach?</em>
      </h2>
      <p>
        Bring two or three target accounts. On a 30-minute call with Jonathan, we'll map who to invite,
        why they would join, and how your team could follow up when there is a commercial fit.
      </p>
      <a className="button button--light" href={SPRINT_CAL_URL} rel="noopener" target="_blank">
        Book a 30-minute fit call <span className="arrow-icon">↗</span>
      </a>
    </div>
  </section>
)
