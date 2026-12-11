import { useEffect } from 'react'
import { Helmet } from 'react-helmet-async'
import { Link, useLocation } from 'react-router-dom'

import PageSEO from '@/components/seo/PageSEO'
import { SprintCta } from '@/components/sprint/SprintCta'
import { SprintHeroVisual } from '@/components/sprint/SprintHeroVisual'
import { SprintFaq, SprintFit, SprintMath, SprintPricing } from '@/components/sprint/SprintOffer'
import { SprintHow, SprintIncluded } from '@/components/sprint/SprintProcess'
import { SprintProofSection, SprintTeam } from '@/components/sprint/SprintProof'
import { SprintSamples } from '@/components/sprint/SprintSamples'
import { SprintPaths, SprintProblem, SprintReferral, SprintWhy } from '@/components/sprint/SprintStory'
import { SPRINT_CAL_URL, SPRINT_FAQ, SPRINT_PATH, SPRINT_SEO } from '@/lib/sprintContent'
import '@/styles/sprint.css'

const SERVICE_JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'Service',
  name: 'The 45-Day Podcast Sprint for M&A firms',
  serviceType: 'Podcast launch and guest booking for M&A advisors, business brokers and buyers',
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

const Brand = () => (
  <>
    <svg viewBox="0 0 36 36" aria-hidden="true"><rect width="36" height="36" fill="#16202e" /><path d="M8 18v-4m5 12V10m5 20V6m5 20V10m5 8v-4" stroke="#f4efe6" strokeWidth="2" strokeLinecap="square" /></svg>
    Get On A Pod
  </>
)

/**
 * The homepage: the 45-day podcast sprint for M&A firms. Every visitor arrives
 * cold, so the page explains the idea before it asks, and the booking button
 * is in the header, the hero and after sections 4, 9 and 12.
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
        themeColor="#f7f4ee"
      />
      <Helmet>
        <script type="application/ld+json">{JSON.stringify(SERVICE_JSON_LD)}</script>
        <script type="application/ld+json">{JSON.stringify(FAQ_JSON_LD)}</script>
      </Helmet>

      <a className="skip" href="#main">Skip to content</a>
      <header id="top" className="nav">
        <div className="wrap nav-in">
          <a className="brand" href="#top" aria-label="Get On A Pod, top of page"><Brand /></a>
          <nav className="nav-links" aria-label="Main navigation">
            <a href="#how">How it works</a>
            <a href="#sample-invite">Sample invite</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">FAQ</a>
          </nav>
          <a className="button button-small" href={SPRINT_CAL_URL}>Book a fit call</a>
        </div>
      </header>

      <main id="main">
        <section className="hero" aria-labelledby="hero-title">
          <div className="wrap hero-in">
            <div className="hero-copy">
              <p className="eyebrow">Podcast origination for M&amp;A firms</p>
              <h1 id="hero-title">Meet hard-to-reach owners years before they sell.</h1>
              <p className="intro">We build your podcast and book five business owners you want to work with as guests within 45 days. We handle invites and scheduling. You host.</p>
              <div className="hero-actions">
                <a className="button" href={SPRINT_CAL_URL}>Book a 30-minute fit call</a>
                <a className="text-link" href="#sample-invite">See a guest invitation</a>
              </div>
              <p className="hero-note">For sell-side advisors, business brokers and buy-side firms. $5,000 one time.</p>
            </div>
            <SprintHeroVisual />
          </div>
        </section>

        <SprintProblem />
        <SprintWhy />
        <SprintPaths />
        <SprintCta line="See whether the owners you want would say yes to an invitation." />
        <SprintReferral />
        <SprintHow />
        <SprintIncluded />
        <SprintSamples />
        <SprintProofSection />
        <SprintCta line="Bring two or three owners you would like to meet. We will tell you honestly whether an invitation would reach them." />
        <SprintTeam />
        <SprintMath />
        <SprintPricing />
        <SprintCta line="Thirty minutes with Jonathan. No deck, no pressure." />
        <SprintFit />
        <SprintFaq />

        <section className="close" aria-labelledby="close-title">
          <div className="wrap">
            <h2 id="close-title">Which owners would you put on the mic?</h2>
            <p>Bring two or three owners you would like to represent or acquire to a 30-minute fit call with Jonathan.</p>
            <a className="button button-light" href={SPRINT_CAL_URL}>Book a 30-minute fit call</a>
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="wrap footer-in">
          <a className="brand" href="#top"><Brand /></a>
          <nav className="footer-links" aria-label="Footer">
            <Link to="/podcast-guesting">Podcast guesting</Link>
            <Link to="/platform">For agencies</Link>
            <Link to="/blog">Blog</Link>
            <Link to="/portal/login">Client sign-in</Link>
            <Link to="/login">Agency sign-in</Link>
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
          </nav>
        </div>
      </footer>
    </div>
  )
}

export default DreamClientSprint
