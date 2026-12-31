import deepakPhoto from '@/assets/sprint/deepak-sharma.webp'
import jonathanPhoto from '@/assets/sprint/jonathan-garces.jpg'
import { SPRINT_CAL_URL } from '@/lib/sprintContent'

export const SprintStandards = () => (
  <section className="section reputation" id="standards">
    <div className="container">
      <div className="eyebrow orange">Your reputation comes first</div>
      <div className="reputation-head">
        <h2 className="display section-title">
          The right people.
          <br />
          <em>The right invitation.</em>
        </h2>
        <p className="section-intro">
          A podcast invitation should never become a disguised sales pitch. You set the guest criteria,
          review the outreach and host a genuine interview.
        </p>
      </div>
      <div className="standards-grid">
        <article>
          <span className="smallcaps">01 / Who gets invited</span>
          <h3>Your target-account strategy, translated into a guest list.</h3>
          <p>
            Agree on industry, geography, responsibilities, company size and the role of the decision-maker. Review
            the 150+ target accounts before we reach out.
          </p>
          <div className="standard-tags">
            <span>Sector</span>
            <span>Role</span>
            <span>Geography</span>
            <span>Company size</span>
          </div>
        </article>
        <article>
          <span className="smallcaps">02 / What they receive</span>
          <h3>A credible invitation that is about their story.</h3>
          <p>
            Approve the copy and show angle. The guest knows who's hosting, why they're being invited and what
            the interview is about.
          </p>
          <div className="standard-tags">
            <span>Approved copy</span>
            <span>Guest-facing show page</span>
          </div>
        </article>
        <article>
          <span className="smallcaps">03 / What happens next</span>
          <h3>Make the first conversation worth having.</h3>
          <p>
            Keep confidential information out of the recording. If a guest wants to
            discuss a business matter, ask permission for a separate conversation.
          </p>
          <div className="standard-tags">
            <span>Genuine interview</span>
            <span>Permission-based follow-up</span>
          </div>
        </article>
      </div>
      <div className="standards-note">
        <b>Five ideal prospects booked, or your money back.</b> Prospects must match the criteria you approve.
        We have up to one year from launch to book all five. The guarantee covers podcast interview bookings, not buying intent, sales opportunities or revenue.
      </div>
    </div>
  </section>
)

export const SprintIncluded = () => (
  <section className="section included" id="deliverables">
    <div className="container">
      <div className="included-header">
        <div>
          <div className="eyebrow orange">Inside the sprint</div>
          <h2 className="display section-title">
            Built for you.
            <br />
            <em>Ready to host.</em>
          </h2>
        </div>
        <p>
          Everything you need to earn a first conversation, prepare for it and keep the relationship going.
          Illustrative deliverable previews below.
        </p>
      </div>
      <div className="deliver-grid">
        <article className="deliver wide">
          <div className="deliver-copy">
            <span className="smallcaps">01 / Guest research</span>
            <h3>150+ target accounts</h3>
            <p>Review the guest, company and interview angle before an invitation ever goes out.</p>
          </div>
          <div className="mini-ui target-ui">
            <div className="mini-top">
              <b>Target account review</b>
              <span>Sample list</span>
            </div>
            <div className="target-row target-header">
              <span>Company profile</span>
              <span>Guest role</span>
              <span>Review</span>
            </div>
            <div className="target-row">
              <span>
                <i className="mini-avatar">M</i> Enterprise software
              </span>
              <span>CTO</span>
              <span className="mini-tag">Approved</span>
            </div>
            <div className="target-row">
              <span>
                <i className="mini-avatar gold">H</i> Professional services
              </span>
              <span>Founder</span>
              <span className="mini-tag">Approved</span>
            </div>
            <div className="target-row">
              <span>
                <i className="mini-avatar blue">D</i> B2B technology
              </span>
              <span>President</span>
              <span className="mini-tag waiting">Review</span>
            </div>
            <div className="mini-foot">Personalized research · Your approval required</div>
          </div>
        </article>
        <article className="deliver">
          <div className="deliver-copy">
            <span className="smallcaps">02 / Show identity</span>
            <h3>Show name, cover art & page</h3>
            <p>A credible guest-facing show page with your short trailer.</p>
          </div>
          <div className="show-preview">
            <div className="cover-art">
              <span>HOW TEAMS WORK</span>
              <strong>
                Built
                <br />
                to <em>Last.</em>
              </strong>
              <div className="cover-orbit" />
              <small>Presented by your team</small>
            </div>
            <div className="show-preview-text">
              <span>EXAMPLE SHOW</span>
              <b>Built to Last</b>
              <p>How teams solve problems and build better businesses.</p>
              <div className="fake-play">
                <span aria-hidden="true">≡</span> Trailer script <small>included</small>
              </div>
            </div>
          </div>
        </article>
        <article className="deliver">
          <div className="deliver-copy">
            <span className="smallcaps">03 / Guest logistics</span>
            <h3>Outreach, booking & scheduling</h3>
            <p>We handle invitations, replies, reminders and reschedules.</p>
          </div>
          <div className="mini-ui calendar-ui">
            <div className="mini-top">
              <b>Interview calendar</b>
              <span>Example week</span>
            </div>
            <div className="calendar-grid">
              <div>MON</div>
              <div>TUE</div>
              <div>WED</div>
              <div>THU</div>
              <div>FRI</div>
              <span />
              <span className="cal-event">
                Owner
                <br />
                interview
              </span>
              <span />
              <span className="cal-event gold">
                Owner
                <br />
                interview
              </span>
              <span />
              <span className="cal-event pale">
                Open
                <br />
                slot
              </span>
              <span />
              <span className="cal-event pale">
                Open
                <br />
                slot
              </span>
              <span />
              <span />
            </div>
            <div className="mini-foot">45-minute recording slots · Illustrative schedule</div>
          </div>
        </article>
        <article className="deliver">
          <div className="deliver-copy">
            <span className="smallcaps">04 / Strategy & rehearsal</span>
            <h3>Your 1:1 podcast coaching</h3>
            <p>
              75 minutes with Deepak to plan the show and review your gear, plus a coached practice episode.
            </p>
          </div>
          <div className="mini-ui brief-ui">
            <div className="mini-top">
              <b>Practice session</b>
              <span>Host preparation</span>
            </div>
            <div className="coach-line">
              <div className="coach-person">YOU</div>
              <div className="coach-wave">▂▅▃▆▂▅▃</div>
              <div className="coach-person secondary">DS</div>
            </div>
            <div className="check-list">
              <span>✓ Show angle & questions</span>
              <span>✓ Camera, mic & lighting</span>
              <span>✓ Practice interview feedback</span>
            </div>
          </div>
        </article>
        <article className="deliver">
          <div className="deliver-copy">
            <span className="smallcaps">05 / Interview intelligence</span>
            <h3>One-page guest briefs</h3>
            <p>Know the business, the guest and the questions worth asking before you record.</p>
          </div>
          <div className="mini-ui brief-ui">
            <div className="mini-top">
              <b>Guest briefing</b>
              <span>Sample</span>
            </div>
            <div className="brief-profile">
              <i className="mini-avatar blue">O</i>
              <div>
                <b>Head of operations</b>
                <small>Growing B2B company</small>
              </div>
            </div>
            <div className="brief-question">
              <small>OPENING QUESTION</small>Which workflow would you most like to improve?
            </div>
            <div className="mini-foot">Company context · Relevant milestones · Questions</div>
          </div>
        </article>
        <article className="deliver wide">
          <div className="deliver-copy">
            <span className="smallcaps">06 / Commercial follow-up</span>
            <h3>Plan the next conversation</h3>
            <p>
              An off-air script and follow-up emails to help your team connect a relevant challenge to a separate
              business conversation. Your sales team qualifies opportunities and manages the follow-up.
            </p>
          </div>
          <div className="follow-flow">
            <div>
              <i>01</i>
              <b>Record</b>
              <small>Have a genuine conversation.</small>
            </div>
            <span>→</span>
            <div>
              <i>02</i>
              <b>Thank</b>
              <small>Share the recording.</small>
            </div>
            <span>→</span>
            <div>
              <i>03</i>
              <b>Explore a fit</b>
              <small>Ask for a separate business conversation.</small>
            </div>
          </div>
        </article>
      </div>
      <p className="included-bottom">
        You own the raw recordings and show assets. Editing, clips, publishing and social posting are not
        included.
      </p>
    </div>
  </section>
)

export const SprintProofSection = () => (
  <section className="section proof" id="results">
    <div className="container">
      <div className="proof-head">
        <div>
          <div className="eyebrow orange">Proof of guest outreach</div>
          <h2 className="display section-title">
            We know how to get people <em>to say yes to an interview.</em>
          </h2>
        </div>
        <div className="proof-note">
          <strong>Important context:</strong> These results are from The Deep End, a{' '}
          <strong>non-M&A podcast</strong>. They demonstrate guest-invitation outreach, not sales meetings,
          sales or revenue for your business.
        </div>
      </div>
      <div className="proof-stats">
        <article className="proof-stat">
          <div className="smallcaps">By day 10 · Interest</div>
          <strong>110+</strong>
          <p>Interested replies to guest invitations.</p>
        </article>
        <article className="proof-stat">
          <div className="smallcaps">By day 10 · Bookings</div>
          <strong>40+</strong>
          <p>Guests booked on the calendar in under 10 days.</p>
        </article>
        <article className="proof-stat">
          <div className="smallcaps">By day 18 · Interest</div>
          <strong>160+</strong>
          <p>Interested replies to guest invitations.</p>
        </article>
      </div>
      <p className="proof-disclosure">
        Results from one Nov–Dec 2026 guest-invite campaign for <em>The Deep End</em>, hosted by Deepak
        Sharma. Interest refers to replies to the guest invitation. Counts are rounded down. Bookings are
        calendar bookings, not recorded episodes or closed deals. These are not M&A campaign results and are
        not a promise of comparable response volume.
      </p>
      <div className="proof-ribbon">
        <strong>3 years of podcast guest-booking experience at Get On A Pod</strong>
        <span>The same outreach discipline, tailored to the buyers and partners you want to meet.</span>
      </div>
    </div>
  </section>
)

export const SprintTeam = () => (
  <section className="section team team-studio" id="team">
    <div className="container">
      <div className="team-mast">
        <span className="team-kicker">
          <span className="team-live-dot" /> MEET THE TEAM
        </span>
        <span className="team-issue">
          THE PEOPLE BEHIND THE MIC <span aria-hidden="true">✳</span>
        </span>
      </div>
      <div className="team-headline">
        <h2 className="display section-title">
          Good outreach.
          <br /> <em>Great conversations.</em>
        </h2>
        <p>
          Two operators. Two complementary specialties. We bring the right people to your table and
          help you make the most of the conversation.
        </p>
      </div>
      <div className="studio-team-grid">
        <article className="studio-profile studio-profile-j">
          <div className="profile-top">
            <div className="profile-photo">
              <img alt="Jonathan Garces" src={jonathanPhoto} loading="lazy" width="480" height="480" />
              <span className="photo-caption">01 / OUTREACH</span>
            </div>
            <div className="profile-side">
              <span className="profile-index">01.</span>
              <div className="profile-metric">
                <strong>
                  7<span> yrs</span>
                </strong>
                <span>Agency experience</span>
              </div>
              <div className="profile-metric">
                <strong>
                  3<span> yrs</span>
                </strong>
                <span>Get On A Pod booking experience</span>
              </div>
              <span className="profile-note">GET THEM IN THE ROOM.</span>
            </div>
          </div>
          <div className="profile-body">
            <span className="profile-role">FOUNDER · OUTREACH STRATEGY</span>
            <h3>
              Jonathan Garces<span>.</span>
            </h3>
            <p>
              Founder of{' '}
              <a href="https://getonapod.com/" target="_blank" rel="noopener">
                Get On A Pod
              </a>{' '}
              and manager of done-for-you lead generation at{' '}
              <a href="https://leadgenjay.com/" target="_blank" rel="noopener">
                Lead Gen Jay
              </a>
              . Seven years of agency experience across outbound, client success and fulfillment.
            </p>
            <div className="profile-duty">
              <span className="duty-icon" aria-hidden="true">
                ↗
              </span>
              <div>
                <b>What I do for your firm</b>
                <p>
                  Define your ideal guest, lead account research, and oversee personalized invitations and
                  guest booking.
                </p>
              </div>
            </div>
            <div className="profile-links">
              <a href="https://www.linkedin.com/in/jonathan-garces/" target="_blank" rel="noopener">
                LinkedIn <span aria-hidden="true">↗</span>
              </a>
              <a href="https://www.starterstory.com/getonapod-com-breakdown" target="_blank" rel="noopener">
                Founder feature <span aria-hidden="true">↗</span>
              </a>
            </div>
          </div>
        </article>
        <article className="studio-profile studio-profile-d">
          <div className="profile-top">
            <div className="profile-photo">
              <img alt="Deepak Sharma" src={deepakPhoto} loading="lazy" width="320" height="320" />
              <span className="photo-caption">02 / THE CONVERSATION</span>
            </div>
            <div className="profile-side">
              <span className="profile-index">02.</span>
              <div className="profile-metric">
                <strong>
                  150<span>+</span>
                </strong>
                <span>Episodes recorded (self-reported)</span>
              </div>
              <div className="profile-metric">
                <strong>2019</strong>
                <span>Started hosting his show</span>
              </div>
              <span className="profile-note">MAKE IT COUNT.</span>
            </div>
          </div>
          <div className="profile-body">
            <span className="profile-role">PODCAST STRATEGY · HOST COACHING</span>
            <h3>
              Deepak Sharma<span>.</span>
            </h3>
            <p>
              Founder of{' '}
              <a href="https://putoutcontent.com/" target="_blank" rel="noopener">
                Put Out Content
              </a>{' '}
              and host of The 1% Show. Deepak reports recording over 150 episodes, including interviews with
              entrepreneurs and business leaders.
            </p>
            <div className="profile-duty">
              <span className="duty-icon" aria-hidden="true">
                ✳
              </span>
              <div>
                <b>What I do for your firm</b>
                <p>
                  Personally lead your 75-minute podcast strategy and setup session, then coach you through a
                  practice episode as your guest.
                </p>
              </div>
            </div>
            <div className="profile-links">
              <a href="https://www.linkedin.com/in/deepaksharmaco/" target="_blank" rel="noopener">
                LinkedIn <span aria-hidden="true">↗</span>
              </a>
              <a
                href="https://podcasts.apple.com/in/podcast/the-1-with-deepak-sharma/id1470838610"
                target="_blank"
                rel="noopener"
              >
                Listen to his show <span aria-hidden="true">↗</span>
              </a>
            </div>
          </div>
        </article>
      </div>
      <div className="team-handoff">
        <div className="handoff-copy">
          <span className="team-kicker">HOW WE WORK TOGETHER</span>
          <h3>
            We handle the setup.
            <br />
            You build the relationship.
          </h3>
        </div>
        <div className="handoff-steps">
          <div>
            <span>01 / JONATHAN + TEAM</span>
            <b>Find & invite</b>
            <p>Approved guests and thoughtful outreach.</p>
          </div>
          <span className="handoff-arrow" aria-hidden="true">
            →
          </span>
          <div>
            <span>02 / DEEPAK</span>
            <b>Plan & rehearse</b>
            <p>Show strategy and a coached practice episode.</p>
          </div>
          <span className="handoff-arrow" aria-hidden="true">
            →
          </span>
          <div>
            <span>03 / YOUR FIRM</span>
            <b>Host & connect</b>
            <p>Five recorded conversations with approved guests.</p>
          </div>
        </div>
        <a className="team-fit-link" href={SPRINT_CAL_URL} target="_blank" rel="noopener">
          Meet Jonathan on a fit call <span aria-hidden="true">↗</span>
        </a>
      </div>
    </div>
  </section>
)
