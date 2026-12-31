import { useCallback, useEffect, useRef, useState } from 'react'
import { Helmet } from 'react-helmet-async'
import { Link, useLocation } from 'react-router-dom'

import PageSEO from '@/components/seo/PageSEO'
import { SprintIncluded, SprintProofSection, SprintStandards, SprintTeam } from '@/components/sprint/SprintDetails'
import { SprintHero, SprintSignalStrip } from '@/components/sprint/SprintHero'
import { SprintFaq, SprintFinal, SprintFit, SprintPricing } from '@/components/sprint/SprintOffer'
import { type SprintGuestSelection } from '@/components/sprint/SprintPipeline'
import { SprintPodcast } from '@/components/sprint/SprintPodcast'
import { SprintProcess } from '@/components/sprint/SprintProcess'
import { SprintOverview } from '@/components/sprint/SprintOverview'
import { SprintStudio } from '@/components/sprint/SprintStudio'
import {
  SPRINT_AUDIENCES,
  SPRINT_CAL_URL,
  SPRINT_FAQ,
  SPRINT_PATH,
  SPRINT_PROFILES,
  SPRINT_SEO,
  SPRINT_STAGES,
  type SprintAudience,
  type SprintStage,
} from '@/lib/sprintContent'
import '@/styles/sprint.css'

const SERVICE_JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'Service',
  name: 'Podcast GTM Sprint: Five Ideal Prospects',
  serviceType: 'Podcast-powered go-to-market channel setup and target-account guest booking',
  provider: { '@type': 'Organization', name: 'Get On A Pod', url: 'https://getonapod.com' },
  description: SPRINT_SEO.description,
  offers: { '@type': 'Offer', price: '10000', priceCurrency: 'USD', description: 'One-time fee: $5,000 at signing and $5,000 when ready to launch.', url: 'https://getonapod.com/#pricing' },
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

const NAV = [
  ['#opportunity', 'What you get'],
  ['#invitation', 'Try an example'],
  ['#how', 'How it works'],
  ['#pricing', 'Pricing'],
  ['#podcast', 'Our podcast'],
]

const Brand = () => (
  <><span aria-hidden="true" className="brand-mark"><i /></span><span>get<span>on</span>apod<span style={{ color: 'var(--orange)' }}>.</span></span></>
)

/**
 * The homepage: the 45-day podcast sprint for B2B companies. The guest pipeline
 * and the outreach studio share one selected guest, so picking a guest in
 * one shows the same guest in the other.
 */
const DreamClientSprint = () => {
  const { hash } = useLocation()
  const [selection, setSelection] = useState<SprintGuestSelection>({ audience: 'sell', index: 0 })
  const [stage, setStage] = useState<SprintStage>('email')
  const [menuOpen, setMenuOpen] = useState(false)
  const [showMobileCta, setShowMobileCta] = useState(false)
  const [activeNav, setActiveNav] = useState('')
  const progressRef = useRef<HTMLDivElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)

  // A hash arriving with the page (a shared #pricing link) has nothing to land
  // on until the route has rendered.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [hash])

  // ?audience=buy&guest=2 opens the studio on that example.
  useEffect(() => {
    const query = new URLSearchParams(window.location.search)
    const audience = query.get('audience') as SprintAudience
    if (!SPRINT_AUDIENCES.includes(audience)) return
    const index = Number(query.get('guest') || 0)
    const validIndex = Number.isInteger(index) && index >= 0 && index < SPRINT_PROFILES[audience].length
    setSelection({ audience, index: validIndex ? index : 0 })
    const sharedStage = query.get('stage') as SprintStage
    if (SPRINT_STAGES.some((item) => item.id === sharedStage)) setStage(sharedStage)
  }, [])

  useEffect(() => {
    const onScroll = () => {
      const root = document.documentElement
      if (progressRef.current) {
        progressRef.current.style.width = `${(root.scrollTop / (root.scrollHeight - root.clientHeight || 1)) * 100}%`
      }
      const hero = document.querySelector('.goap-home .new-hero')
      const final = document.querySelector('.goap-home .final')
      if (hero && final) {
        setShowMobileCta(hero.getBoundingClientRect().bottom <= 90 && final.getBoundingClientRect().top >= window.innerHeight)
      }
      let active = ''
      for (const [target] of NAV) {
        const el = document.querySelector(target)
        if (el && el.getBoundingClientRect().top < 130) active = target
      }
      setActiveNav(active)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [])

  useEffect(() => {
    document.body.classList.toggle('goap-menu-open', menuOpen)
    if (!menuOpen) return undefined
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setMenuOpen(false)
      toggleRef.current?.focus()
    }
    const onResize = () => {
      if (window.innerWidth > 780) setMenuOpen(false)
    }
    window.addEventListener('resize', onResize)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onResize)
      document.body.classList.remove('goap-menu-open')
    }
  }, [menuOpen])

  const onInvite = useCallback((audience: SprintAudience, index = 0) => {
    setSelection({ audience, index })
    setStage('email')
  }, [])

  return (
    <div className="goap-home">
      <PageSEO
        title={SPRINT_SEO.title}
        description={SPRINT_SEO.description}
        path={SPRINT_PATH}
        image={SPRINT_SEO.image}
        imageAlt={SPRINT_SEO.imageAlt}
        themeColor="#fffaf1"
      />
      <Helmet>
        <script type="application/ld+json">{JSON.stringify(SERVICE_JSON_LD)}</script>
        <script type="application/ld+json">{JSON.stringify(FAQ_JSON_LD)}</script>
      </Helmet>

      <div ref={progressRef} aria-hidden="true" id="progress" />
      <header className="site-header" id="top">
        <nav aria-label="Main navigation" className="nav container">
          <a aria-label="Get On A Pod home" className="brand" href="#top"><Brand /></a>
          <div className={menuOpen ? 'nav-links open' : 'nav-links'} id="nav-links">
            {NAV.map(([target, label]) => (
              <a key={target} href={target} aria-current={activeNav === target ? 'true' : undefined} onClick={() => setMenuOpen(false)}>{label}</a>
            ))}
          </div>
          <a className="button nav-cta" href={SPRINT_CAL_URL} rel="noopener" target="_blank">Book a fit call <span className="arrow-icon">↗</span></a>
          <button
            ref={toggleRef}
            aria-controls="nav-links"
            aria-expanded={menuOpen}
            aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
            className="mobile-toggle"
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
          >{menuOpen ? '✕' : '☰'}</button>
        </nav>
      </header>

      <main>
        <SprintHero />
        <SprintSignalStrip />
        <SprintOverview selection={selection} onSelect={onInvite} />
        <SprintStudio selection={selection} stage={stage} onSelect={setSelection} onStage={setStage} />
        <SprintProofSection />
        <SprintProcess />
        <SprintIncluded />
        <SprintPricing />
        <SprintStandards />
        <SprintFit />
        <SprintTeam />
        <SprintPodcast />
        <SprintFaq />
        <SprintFinal />
      </main>

      <footer className="footer">
        <div className="container footer-row">
          <div>
            <a className="brand" href="#top"><Brand /></a>
            <p>A new way into your target accounts. © {new Date().getFullYear()} Get On A Pod.</p>
          </div>
          <div className="footer-links">
            <Link to="/podcast-guesting">Podcast guesting</Link>
            <Link to="/platform">For agencies</Link>
            <Link to="/blog">Blog</Link>
            <Link to="/portal/login">Client sign-in</Link>
            <Link to="/login">Agency sign-in</Link>
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
            <a href="#top">Back to top ↑</a>
          </div>
        </div>
      </footer>
      <div className="mobile-fit" hidden={!showMobileCta || menuOpen}>
        <div><strong>Reach your target accounts.</strong><small>30-minute fit call</small></div>
        <a className="button" href={SPRINT_CAL_URL} rel="noopener" target="_blank">Book a fit call ↗</a>
      </div>
    </div>
  )
}

export default DreamClientSprint
