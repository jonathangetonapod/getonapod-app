import { useEffect } from 'react'
import { Helmet } from 'react-helmet-async'
import { Link, useLocation } from 'react-router-dom'

import deepakPhoto from '@/assets/sprint/deepak-sharma.webp'
import jonathanPhoto from '@/assets/sprint/jonathan-garces.jpg'
import PageSEO from '@/components/seo/PageSEO'
import { SprintHeroArt } from '@/components/sprint/SprintHeroArt'
import { SprintSamples } from '@/components/sprint/SprintSamples'
import { SPRINT_CAL_URL, SPRINT_FAQ, SPRINT_PATH, SPRINT_SEO } from '@/lib/sprintContent'
import '@/styles/sprint.css'

const SERVICE_JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'Service',
  name: 'The 45-Day Dream Client Podcast Sprint',
  serviceType: 'B2B podcast launch and guest booking',
  provider: { '@type': 'Organization', name: 'Get On A Pod', url: 'https://getonapod.com' },
  description: SPRINT_SEO.description,
  offers: { '@type': 'Offer', price: '5000', priceCurrency: 'USD', url: 'https://getonapod.com/#pricing' },
}

const FAQ_JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: SPRINT_FAQ.map((item) => ({
    '@type': 'Question',
    name: item.q,
    acceptedAnswer: { '@type': 'Answer', text: item.a },
  })),
}

/**
 * The homepage: the 45-Day Dream Client Podcast Sprint.
 *
 * Self-contained: its own nav, footer, palette and fonts, all scoped under
 * .sprint-page. It states its price; every call to action books a call.
 */
const DreamClientSprint = () => {
  const { hash } = useLocation()

  // A hash arriving with the page (a shared #pricing link) has nothing to land
  // on until the route has rendered.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [hash])

  return (
    <div className="sprint-page">
      <PageSEO
        title={SPRINT_SEO.title}
        description={SPRINT_SEO.description}
        path={SPRINT_PATH}
        image={SPRINT_SEO.image}
        imageAlt={SPRINT_SEO.imageAlt}
        themeColor="#f7f2e7"
      />
      <Helmet>
        <script type="application/ld+json">{JSON.stringify(SERVICE_JSON_LD)}</script>
        <script type="application/ld+json">{JSON.stringify(FAQ_JSON_LD)}</script>
      </Helmet>

      <a className="skip" href="#main">Skip to content</a>
      <header id="top" className="wrap nav">
        <a className="brand" href="#top" aria-label="Get On A Pod home"><svg viewBox="0 0 36 36" aria-hidden="true"><rect width="36" height="36" fill="#ff6739"/><path d="M8 18v-4m5 12V10m5 20V6m5 20V10m5 8v-4" stroke="#181714" strokeWidth="2" strokeLinecap="square"/></svg>Get On A Pod</a>
        <nav className="nav-links" aria-label="Main navigation"><a href="#how">How it works</a><a href="#team">Meet the team</a><a href="#proof">Results</a><a href="#pricing">Pricing</a></nav>
        <a className="button button-black" href={SPRINT_CAL_URL}>Book a fit call</a>
      </header>
      <main id="main">
      <section className="wrap hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <p className="tag"><span className="mark"></span>The 45-Day Dream Client Podcast Sprint</p>
          <h1 id="hero-title">Get your<br />dream clients <span>on the mic.</span></h1>
          <p className="intro">We build your B2B podcast and get <strong>five buyers you want to work with</strong> on it in 45 days. We handle the invites and scheduling. You host the conversations.</p>
          <div className="hero-actions"><a className="button" href={SPRINT_CAL_URL}>Book a 30-minute fit call</a><a className="text-link" href="#sample-invite">See a guest invitation</a></div>
          <p className="hero-note">For B2B owners selling $10K+ deals · $5,000 one time</p>
        </div>
        <figure className="art">
          <SprintHeroArt />
          <figcaption className="art-caption tag"><span>Host / Guest</span><span>45 minutes per episode</span></figcaption>
        </figure>
      </section>
      <section className="band-dark proof" aria-label="The Deep End campaign results at a glance">
        <div className="wrap proof-grid">
          <div><div className="tag"><span className="mark"></span>Campaign results</div><div className="proof-name">The Deep End</div><p className="proof-name-small">One guest-invite campaign</p></div>
          <div className="metric"><strong>40+</strong><span>guests booked in under 10 days</span></div>
          <div className="metric"><strong>160+</strong><span>potential clients interested in being guests</span></div>
          <div className="metric"><strong>3 yrs</strong><span>of booking experience at Get On A Pod</span></div>
        </div>
      </section>
      <section className="wrap section mechanism" id="how">
        <div><span className="tag heading-tag">How the sprint works</span><h2>Start with an <em>invitation.</em></h2><p className="lead">If you usually meet your best buyers through introductions or at events, a podcast gives you another reason to get in the room. Ask them about the work they know best. See where the conversation leads.</p><p className="fit"><strong>Best fit:</strong> B2B owners with a proven $10K+ offer who usually meet buyers through introductions. Explore examples for retained search firms, hospitality design studios, specialized CFO firms, benefits brokers and M&amp;A advisors.</p></div>
        <div>
          <article className="step"><span className="step-num" aria-hidden="true">01</span><div><h3>Design the show around your buyers</h3><p>Start with a one-on-one podcast strategy call with Deepak Sharma. We build your show page and 150+ target-account list while you rehearse an episode.</p></div></article>
          <article className="step"><span className="step-num" aria-hidden="true">02</span><div><h3>Invite the people you want to meet</h3><p>You approve the list and the emails. We send the invites, book guests, handle reschedules and give you a short brief before each recording.</p></div></article>
          <article className="step"><span className="step-num" aria-hidden="true">03</span><div><h3>Record five real conversations</h3><p>Show up for 45 minutes per episode. Keep the recordings, publish on your terms and use the follow-up kit when there’s a genuine business fit.</p></div></article>
        </div>
      </section>
      <section className="team-section section" id="team" aria-labelledby="team-title">
        <div className="wrap">
          <h2 id="team-title">Meet the team</h2>
          <div className="team-list">
            <article className="team-member" id="jonathan" aria-labelledby="jonathan-heading">
              <header><img src={jonathanPhoto} width="120" height="120" alt="Jonathan Garces" loading="lazy" /><div><p className="tag">Guest outreach</p><h3 id="jonathan-heading">Jonathan Garces</h3></div></header>
              <p>Jonathan founded <a href="https://getonapod.com/">Get On A Pod</a>, where he leads outreach to get tech founders and SaaS owners booked on podcasts. He also manages done-for-you lead generation at <a href="https://leadgenjay.com/">Lead Gen Jay</a>, helping B2B teams identify buyers and reach them by email. He brings about seven years of U.S. agency experience in outbound and client success.</p>
              <p>On your fit call, bring Jonathan two or three companies you’d love to meet. You’ll talk through who makes the buying decision and what would make a podcast invitation worth their time.</p>
            </article>
            <article className="team-member" aria-labelledby="deepak-heading">
              <header><img src={deepakPhoto} width="120" height="120" alt="Deepak Sharma" loading="lazy" /><div><p className="tag">Podcast strategy &amp; coaching</p><h3 id="deepak-heading">Deepak Sharma</h3></div></header>
              <p>Deepak founded <a href="https://putoutcontent.com/#about">Put Out Content</a> and has recorded 150+ episodes since starting <em>The 1% Show</em> in 2019. His guests have included Greg O’Gallagher and Robert Breedlove.</p>
              <p>On your 75-minute strategy call, Deepak helps you pick a show angle, shape your questions and check your setup. Then he takes the guest seat for a practice interview so you can rehearse before your first buyer joins.</p>
            </article>
          </div>
        </div>
      </section>
      <SprintSamples />
      <section className="studio section" id="included">
        <div className="wrap studio-grid">
          <div><span className="tag heading-tag">What’s included</span><h2>Everything to get you recording.</h2></div>
          <div>
            <ul className="tracks">
              <li><strong>75-minute podcast call with Deepak</strong><span>Show angle, guest profile, interview questions and a setup review</span></li>
              <li><strong>Coached practice episode</strong><span>Rehearse with Deepak before your first real guest</span></li>
              <li><strong>Show name, cover + page</strong><span>A show page with your short trailer for prospective guests</span></li>
              <li><strong>150+ target accounts</strong><span>A list you approve before outreach starts</span></li>
              <li><strong>Outreach + guest logistics</strong><span>Invites, booking, reminders, rebooking and guest briefs</span></li>
              <li><strong>Guest-to-client follow-up kit</strong><span>An off-air script and follow-up emails</span></li>
            </ul>
          </div>
        </div>
      </section>
      <section id="proof" className="band-dark section">
        <div className="wrap case-grid">
          <div><span className="tag heading-tag">The Deep End / Case study</span><h2>40+ guests booked.<br /><em>Under 10 days.</em></h2><p className="lead muted">We sent guest invitations for Deepak Sharma’s show, The Deep End. Here’s how interest and bookings built over one campaign.</p></div>
          <div className="record">
            <div className="record-top tag"><span>Campaign timeline</span><span>Nov–Dec 2026</span></div>
            <div className="record-row"><span className="tag">By day 10</span><span><strong>110+</strong> interested replies</span></div>
            <div className="record-row"><span className="tag">By day 10</span><span><strong>40+</strong> booked guests</span></div>
            <div className="record-row"><span className="tag">By day 18</span><span><strong>160+</strong> interested replies</span></div>
            <p className="record-note">Results from our campaign for The Deep End. Interest refers to replies to the guest invitation. Counts are rounded down. Bookings are calendar bookings, not recorded episodes or closed deals.</p>
          </div>
        </div>
      </section>
      <section className="wrap section offer" id="pricing">
        <div className="price-card">
          <div className="tag">One-time sprint price</div>
          <p className="price">$5,000</p>
          <p className="price-scope">Five recorded interviews with guests who match the profile you approve. You keep the recordings, show assets and follow-up kit.</p>
          <div className="payment"><strong>At signing</strong><span>$2,500</span></div>
          <div className="payment"><strong>On Launch Day</strong><span>$2,500</span></div>
          <a className="button" href={SPRINT_CAL_URL}>Book a 30-minute fit call</a>
        </div>
        <div className="guarantee">
          <span className="tag heading-tag">The results guarantee</span><h2>Five booked in 14 days.<br />Five recorded in 45.</h2>
          <p className="promise">If we miss either milestone, we work for free until you’ve recorded five approved guests. Then we add two more on us.</p>
          <p className="terms">The clock starts on Launch Day once your second payment clears and invites go out. Approve the guest list and invites within five business days, open at least six recording slots each week and show up for your sessions. The guarantee covers recorded conversations with approved guests, not closed deals.</p>
          <p className="founding"><strong>Founding bonus.</strong> Your first month of ongoing guest booking is included.</p>
        </div>
      </section>
      <section className="faq section" id="faq">
        <div className="wrap faq-grid">
          <div><span className="tag heading-tag">Before you book</span><h2>Good to know.</h2></div>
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
      <section className="close"><div className="wrap"><h2>Who would you put on the mic?</h2><p>Bring two or three dream accounts to a 30-minute fit call with Jonathan.</p><a className="button button-black" href={SPRINT_CAL_URL}>Book a fit call with Jonathan</a></div></section>
      </main>
      <footer className="wrap footer"><a className="brand" href="#top">Get On A Pod</a>
        <nav className="footer-links" aria-label="Footer">
          <Link to="/podcast-guesting">Podcast guesting</Link>
          <Link to="/clips">Clips</Link>
          <Link to="/platform">For agencies</Link>
          <Link to="/blog">Blog</Link>
          <Link to="/portal/login">Client sign-in</Link>
          <Link to="/login">Agency sign-in</Link>
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms</Link>
        </nav>
      </footer>
    </div>
  )
}

export default DreamClientSprint
