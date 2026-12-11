import jonathanPhoto from '@/assets/sprint/jonathan-garces.jpg'
import type { SprintAudience } from '@/lib/sprintContent'

export const SprintOpportunity = () => (
  <section className="section tension" id="opportunity">
    <div className="container">
      <div className="eyebrow" style={{ color: '#ffbf9f' }}>
        The timing problem
      </div>
      <h2 className="display section-title">
        Everyone wants the owner <em>when they're ready to sell.</em>
      </h2>
      <p className="section-intro">
        By then, the relationship may already belong to someone else. The challenge isn't finding a business
        owner. It's earning a conversation before there's a transaction on the table.
      </p>
      <div className="tension-grid reveal">
        <article className="tension-card">
          <span className="num">01</span>
          <h3>Referrals arrive when they arrive.</h3>
          <p>
            Even strong relationships don't give you a predictable way to meet the next owner in your target
            industry.
          </p>
        </article>
        <article className="tension-card">
          <span className="num">02</span>
          <h3>“We have a buyer” sounds like every other email.</h3>
          <p>
            Owners who've spent decades building a business have heard the same acquisition approach before.
          </p>
        </article>
        <article className="tension-card">
          <span className="num">03</span>
          <h3>The best conversations start years earlier.</h3>
          <p>
            An owner may be two to five years from a sale, or may never sell. You still want to know them now.
          </p>
        </article>
      </div>
      <div className="timing-journey" aria-labelledby="timing-journey-heading">
        <div className="timing-journey-head">
          <span className="timing-tag">
            <span aria-hidden="true">●</span> THE RELATIONSHIP WINDOW
          </span>
          <span className="timing-caption">Illustrative sequence · not to scale</span>
        </div>
        <h3 id="timing-journey-heading">
          Build the relationship <em>before the deal.</em>
        </h3>
        <ol className="timing-steps">
          <li>
            <span className="timing-stage">01 / TODAY</span>
            <div className="timing-node" aria-hidden="true">
              01
            </div>
            <strong>No sale planned.</strong>
            <p>The owner is focused on running the business.</p>
          </li>
          <li className="timing-now">
            <span className="timing-stage">02 / THE OPPORTUNITY</span>
            <div className="timing-node" aria-hidden="true">
              02
            </div>
            <strong>Get them on the mic.</strong>
            <p>Invite, interview and stay connected.</p>
            <span className="timing-flag">BUILD THE RELATIONSHIP HERE</span>
          </li>
          <li>
            <span className="timing-stage">03 / LATER</span>
            <div className="timing-node" aria-hidden="true">
              03
            </div>
            <strong>A decision may emerge.</strong>
            <p>If and when the owner is ready.</p>
          </li>
        </ol>
      </div>
      <div aria-labelledby="market-heading" className="market-evidence market-visual">
        <header className="market-heading">
          <span className="smallcaps">Independent market research</span>
          <h3 id="market-heading">Why starting earlier matters.</h3>
          <p>Two findings that make the case for building owner relationships before a transaction.</p>
        </header>
        <div className="market-cards">
          <article className="market-card">
            <span className="market-kicker">01 / Exit planning</span>
            <div className="market-big">
              60–90<span>%</span>
            </div>
            <h4>Most sellers start planning late.</h4>
            <p>
              Depending on deal size, 60–90% of sellers did less than a year of exit planning or none at all.
            </p>
            <figure
              aria-label="Reported range from 60 percent to 90 percent, varying by deal size"
              className="market-range"
            >
              <div className="range-labels">
                <span>Reported range</span>
                <span>60–90%</span>
              </div>
              <div className="range-scale">
                <div className="range-low" />
                <div className="range-band" />
                <div className="range-high" />
              </div>
              <div className="range-ticks">
                <span>0%</span>
                <span>60%</span>
                <span>90%</span>
                <span>100%</span>
              </div>
              <figcaption>
                The highlighted interval shows the reported range, not a single overall percentage.
              </figcaption>
            </figure>
            <a
              href="https://www.prnewswire.com/news-releases/the-market-pulse-survey-q2-2026-reports-the-latest-trends-in-business-sales-up-to-50m-302858664.html"
              rel="noopener"
              target="_blank"
            >
              IBBA & M&A Source · Q2 2026 Market Pulse <span aria-hidden="true">↗</span>
            </a>
          </article>
          <article className="market-card">
            <span className="market-kicker">02 / Proprietary sourcing</span>
            <h4 className="market-access">
              Earlier access.
              <br />
              Stronger relationships.
            </h4>
            <p>
              Independent sponsors value proprietary sourcing for stronger owner relationships and reduced
              competition.
            </p>
            <div aria-label="Illustrative relationship-building sequence" className="market-path">
              <div>
                <span className="market-dot">01</span>
                <span>
                  <b>Meet the owner</b>
                  <small>Before a sale is planned</small>
                </span>
              </div>
              <div>
                <span className="market-dot">02</span>
                <span>
                  <b>Build the relationship</b>
                  <small>Stay connected over time</small>
                </span>
              </div>
              <div>
                <span className="market-dot">03</span>
                <span>
                  <b>A decision may emerge</b>
                  <small>If and when the owner is ready</small>
                </span>
              </div>
            </div>
            <a
              href="https://www.axial.net/forum/axials-2026-independent-sponsor-report/"
              rel="noopener"
              target="_blank"
            >
              Axial · 2026 Independent Sponsor Report <span aria-hidden="true">↗</span>
            </a>
          </article>
        </div>
        <p className="market-note">
          Market context, not Get On A Pod campaign results or a prediction of transactions.
        </p>
      </div>
    </div>
  </section>
)

export const SprintWhy = () => (
  <section className="section why">
    <div className="container">
      <div className="eyebrow orange">Change the reason for reaching out</div>
      <h2 className="display section-title">
        A pitch asks for a deal.
        <br />
        <em>An invitation asks for a story.</em>
      </h2>
      <p className="section-intro">
        The show isn't about selling a company. It's about how an owner built it: the decisions, the mistakes,
        the people and the turning points. That makes the conversation worth having on its own.
      </p>
      <div className="compare reveal">
        <article className="compare-card bad">
          <div className="compare-label">
            <span>Typical acquisition outreach</span>
            <span className="indicator">The pitch</span>
          </div>
          <h3>“We represent buyers interested in businesses like yours.”</h3>
          <p>It asks the owner to think about a transaction they may not want to discuss.</p>
        </article>
        <article className="compare-card good">
          <div className="compare-label">
            <span>A more interesting invitation</span>
            <span className="indicator">The conversation</span>
          </div>
          <h3>
            “What did it take to build your second location without losing what made the first one work?”
          </h3>
          <p>It recognizes something they've actually done and gives them a reason to tell the story.</p>
          <span className="corner">An easier first yes.</span>
        </article>
      </div>
      <div className="why-summary">
        <div className="mini-rule" style={{ marginTop: '17px' }} />
        <strong>
          You're not asking them to sell.
          <br />
          You're asking them to talk about what they built.
        </strong>
        <p>
          Any potential business discussion belongs off-air, afterward, and only if there's a genuine reason
          to continue.
        </p>
      </div>
    </div>
  </section>
)

export const SprintWalkthrough = () => (
  <section className="walkthrough">
    <div className="container walkthrough-inner">
      <div>
        <div className="eyebrow orange">A note from Jonathan</div>
        <h2 className="display">A different way to earn the first conversation.</h2>
        <p>
          We book people for a living. The premise is simple: give an owner a reason to spend time with you
          that isn't a transaction pitch. We'll help you build a show around that owner's experience, handle
          the outreach, and prepare you for the interview.
        </p>
        <a className="text-link" href="#team">
          Meet the team ↗
        </a>
      </div>
      <div className="walk-card">
        <div className="walk-person">
          <img alt="Jonathan Garces" loading="lazy" src={jonathanPhoto} />
          <div>
            <b>Jonathan Garces</b>
            <small>Founder, Get On A Pod</small>
          </div>
        </div>
        <span className="smallcaps">THE 3-STEP MECHANISM</span>
        <div>
          <i>01</i>
          <b>Choose the owners you want to know.</b>
        </div>
        <div>
          <i>02</i>
          <b>Invite them to share their story.</b>
        </div>
        <div>
          <i>03</i>
          <b>Build the relationship from there.</b>
        </div>
      </div>
    </div>
  </section>
)

export const SprintPaths = ({ onInvite }: { onInvite: (audience: SprintAudience) => void }) => (
  <section className="section paths" id="paths">
    <div className="container">
      <div className="paths-head">
        <div>
          <div className="eyebrow orange">One approach, two sides of the table</div>
          <h2 className="display section-title">
            Different mandate.
            <br />
            <em>Same advantage.</em>
          </h2>
        </div>
        <p>
          Build familiarity with the owners who matter to your strategy, before they have a reason to return a
          sales call.
        </p>
      </div>
      <div className="paths-grid">
        <article className="path path--sell reveal">
          <div>
            <div className="eyebrow">01 / Sell-side advisory</div>
            <h3>Be the advisor they call when they're ready.</h3>
            <p>
              For M&A advisors, boutique investment banks and business brokers. Interview founders in your
              industry long before they're planning an exit.
            </p>
          </div>
          <a onClick={() => onInvite('sell')} href="#invitation">
            See a sell-side invitation ↗
          </a>
        </article>
        <article className="path path--buy reveal">
          <div>
            <div className="eyebrow">02 / Buy-side investing</div>
            <h3>Meet owners before the deal goes to auction.</h3>
            <p>
              For independent sponsors, search funds, holdcos and small PE firms. Build direct relationships
              with operators you genuinely admire.
            </p>
          </div>
          <a onClick={() => onInvite('buy')} href="#invitation">
            See a buy-side invitation ↗
          </a>
        </article>
      </div>
    </div>
  </section>
)

export const SprintReferral = ({ onInvite }: { onInvite: (audience: SprintAudience) => void }) => (
  <section className="referral">
    <div className="container referral-grid">
      <div>
        <div className="eyebrow">A third use case</div>
        <h3>
          Don't forget the people <em>owners already trust.</em>
        </h3>
        <p>
          Invite referral partners as guests, too. A conversation with a CPA, transaction attorney or wealth
          advisor can build a relationship that outlasts a networking event.
        </p>
      </div>
      <div className="referral-roles">
        <span>CPAs</span>
        <span>Transaction attorneys</span>
        <span>Wealth advisors</span>
        <span>Industry operators</span>
        <a
          onClick={() => onInvite('referral')}
          href="#invitation"
          style={{
            alignSelf: 'center',
            fontSize: '12px',
            fontWeight: '800',
            margin: '0 10px',
            textUnderlineOffset: '4px',
          }}
        >
          See a referral invitation ↗
        </a>
      </div>
    </div>
  </section>
)
