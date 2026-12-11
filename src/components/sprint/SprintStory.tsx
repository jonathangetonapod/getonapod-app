import { SPRINT_PATHS, SPRINT_PROBLEMS, SPRINT_REFERRAL_SOURCES } from '@/lib/sprintContent'

/** Sections 2 to 5: the problem, why an invitation works, the two paths and referral sources. */
export const SprintProblem = () => (
  <section className="section" id="problem" aria-labelledby="problem-title">
    <div className="wrap">
      <p className="eyebrow">The problem</p>
      <h2 id="problem-title">Every firm is chasing the same owner.</h2>
      <p className="lead">The owner of a healthy business who is not selling yet. Hard to reach, pitched constantly and in no hurry.</p>
      <div className="problem-grid">
        {SPRINT_PROBLEMS.map((item, index) => (
          <article key={item.title} className="problem">
            <span className="numeral" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
            <h3>{item.title}</h3>
            <p>{item.body}</p>
          </article>
        ))}
      </div>
    </div>
  </section>
)

export const SprintWhy = () => (
  <section className="section section-tint" id="why" aria-labelledby="why-title">
    <div className="wrap split">
      <div>
        <p className="eyebrow">Why a podcast works</p>
        <h2 id="why-title">An invitation flatters. A pitch gets deleted.</h2>
        <p className="lead">Hard-to-reach owners say no to buyers and bankers. They say yes to telling the story of how they built the company. The show is about that story, never about selling.</p>
        <p className="body-copy">You get 45 minutes of the owner’s full attention, a reason to follow up and a relationship that starts years before a deal exists.</p>
      </div>
      <div className="inbox" aria-label="Two emails in an owner’s inbox">
        <div className="inbox-row inbox-ignored">
          <span className="inbox-from">M&amp;A Partners Group</span>
          <span className="inbox-subject">Confidential: buyer interest in your company</span>
          <span className="inbox-tag">Deleted</span>
        </div>
        <div className="inbox-row inbox-ignored">
          <span className="inbox-from">Capital Advisors</span>
          <span className="inbox-subject">We have a qualified acquirer for businesses like yours</span>
          <span className="inbox-tag">Deleted</span>
        </div>
        <div className="inbox-row inbox-opened">
          <span className="inbox-from">The Second Generation</span>
          <span className="inbox-subject">Would you tell the story of your commercial launch?</span>
          <span className="inbox-tag">Replied</span>
        </div>
      </div>
    </div>
  </section>
)

export const SprintPaths = () => (
  <section className="section" id="paths" aria-labelledby="paths-title">
    <div className="wrap">
      <p className="eyebrow">Two ways firms use it</p>
      <h2 id="paths-title">Origination for both sides of the table.</h2>
      <div className="paths">
        {SPRINT_PATHS.map((path) => (
          <article key={path.headline} className="path">
            <p className="path-side">{path.side}</p>
            <h3>{path.headline}</h3>
            <ul>
              {path.points.map((point) => <li key={point}>{point}</li>)}
            </ul>
          </article>
        ))}
      </div>
    </div>
  </section>
)

export const SprintReferral = () => (
  <section className="section section-tint" id="referral" aria-labelledby="referral-title">
    <div className="wrap split">
      <div>
        <p className="eyebrow">A third use</p>
        <h2 id="referral-title">Interview the people who send you deals.</h2>
      </div>
      <div>
        <p className="lead">The same show works for referral sources. Invite the advisors whose clients are the owners you want to meet, and give them a reason to think of you first.</p>
        <ul className="chips">
          {SPRINT_REFERRAL_SOURCES.map((source) => <li key={source}>{source}</li>)}
        </ul>
      </div>
    </div>
  </section>
)
