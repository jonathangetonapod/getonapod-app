import { useCallback, useEffect, useMemo, useState } from 'react'
import { Helmet } from 'react-helmet-async'
import { Link } from 'react-router-dom'

import jonathanPhoto from '@/assets/sprint/jonathan-garces.jpg'
import { EpisodeArt, EpisodePlayer, PlayIcon } from '@/components/podcastShow/EpisodeArt'
import { EpisodeDialog } from '@/components/podcastShow/EpisodeDialog'
import { ShowPoster } from '@/components/podcastShow/ShowPoster'
import PageSEO from '@/components/seo/PageSEO'
import {
  episodeMeta,
  PODCAST_DEMO_MODE,
  PODCAST_HOST_LINKEDIN,
  PODCAST_PATH,
  PODCAST_SEO,
  visiblePodcastEpisodes,
  youtubeId,
  type PodcastEpisode,
} from '@/lib/podcastShowContent'
import '@/styles/podcast-show.css'

const EPISODE_HASH = '#episode='

const SERIES_JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'PodcastSeries',
  name: 'Across the Table',
  description: PODCAST_SEO.description,
  url: `https://getonapod.com${PODCAST_PATH}`,
  author: { '@type': 'Person', name: 'Jonathan Garces' },
  publisher: { '@type': 'Organization', name: 'Get On A Pod', url: 'https://getonapod.com' },
}

const isPlayable = (episode: PodcastEpisode) => episode.status === 'published' && Boolean(youtubeId(episode.videoUrl))

/**
 * /podcast: "Across the Table". Until an episode is published it shows the
 * illustrative episode concepts, labelled as concepts everywhere they appear.
 */
const PodcastShow = () => {
  const episodes = useMemo(() => visiblePodcastEpisodes(), [])
  const hasPublished = episodes.some((e) => e.status === 'published')
  const featured = episodes[0]
  const [category, setCategory] = useState('All')
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [featurePlaying, setFeaturePlaying] = useState(false)

  const categories = useMemo(() => ['All', ...new Set(episodes.map((e) => e.category))], [episodes])
  const found = useMemo(() => {
    const q = query.trim().toLowerCase()
    return episodes.filter((e) => (category === 'All' || e.category === category)
      && [e.title, e.summary, e.sector, e.guest, e.category].join(' ').toLowerCase().includes(q))
  }, [episodes, category, query])

  const open = useCallback((id: string) => {
    setOpenId(id)
    window.history.replaceState(null, '', `${EPISODE_HASH}${encodeURIComponent(id)}`)
  }, [])

  const close = useCallback(() => {
    setOpenId(null)
    if (window.location.hash.startsWith(EPISODE_HASH)) window.history.replaceState(null, '', '#episodes')
  }, [])

  // #episode=<id> opens that episode, so an episode link can be shared.
  useEffect(() => {
    const readHash = () => {
      const { hash } = window.location
      if (!hash.startsWith(EPISODE_HASH)) return
      const id = decodeURIComponent(hash.slice(EPISODE_HASH.length))
      if (episodes.some((e) => e.id === id)) setOpenId(id)
    }
    readHash()
    window.addEventListener('hashchange', readHash)
    return () => window.removeEventListener('hashchange', readHash)
  }, [episodes])

  const reset = () => { setCategory('All'); setQuery('') }
  const noun = hasPublished ? 'episode' : 'episode concept'

  return (
    <div className="att-page" id="top">
      <PageSEO title={PODCAST_SEO.title} description={PODCAST_SEO.description} path={PODCAST_PATH} themeColor="#fffaf1" />
      <Helmet><script type="application/ld+json">{JSON.stringify(SERIES_JSON_LD)}</script></Helmet>

      <a className="skip" href="#episodes">Skip to episodes</a>
      <header className="wrap">
        <nav aria-label="Main navigation" className="nav">
          <Link className="brand" to="/"><span aria-hidden="true" className="logo">≋</span>getonapod<b>.</b></Link>
          <div className="links">
            <Link to="/">Home</Link>
            <a aria-current="page" href="#top">Podcast</a>
            <a href="#episodes">Episodes</a>
            <a href="#host">The host</a>
            <Link className="btn light" to="/">For M&amp;A firms ↗</Link>
          </div>
        </nav>
        <div className="edition mono"><span>A Get On A Pod original · Hosted by Jonathan Garces</span><span><i className="dot" /><span>{hasPublished ? 'Now publishing' : 'Coming soon'}</span></span></div>
      </header>

      <main>
        <section className="hero wrap">
          <div>
            <span className="mono">Founders. Operators. People worth knowing.</span>
            <h1>Across<br />the <em>Table.</em></h1>
            <p className="intro">Real conversations with founders, entrepreneurs, investors and operators about what they build, how they think, and the lessons they learn along the way.</p>
            <div className="hero-actions"><a className="btn coral" href="#featured">Explore the show <span>↓</span></a><a className="btn light" href="#episodes">Browse episodes ↗</a></div>
            <div className="hostline"><img alt="Jonathan Garces" src={jonathanPhoto} width="43" height="43" /><div><strong>Hosted by Jonathan Garces</strong><br /><span style={{ color: 'var(--muted)' }}>Founder, Get On A Pod</span></div></div>
          </div>
          <ShowPoster />
        </section>
        <div className="ticker"><div className="wrap"><span>Founders &amp; owners</span><b>✳</b><span>Behind the business</span><b>✳</b><span>Lessons worth sharing</span></div></div>

        <section className="section wrap" id="featured">
          <div className="section-head">
            <div><span className="mono">01 / In the spotlight</span><h2>{hasPublished ? 'Latest episode.' : 'First on the mic.'}</h2></div>
            <p>{hasPublished ? 'Watch or listen to our latest conversation.' : 'A preview of the conversations we want to have. Actual episodes will appear here after launch.'}</p>
          </div>
          {featured
            ? (
              <article className="feature">
                <div className="feature-visual">
                  {isPlayable(featured)
                    ? <EpisodePlayer episode={featured} playing={featurePlaying} onPlay={() => setFeaturePlaying(true)} />
                    : <EpisodeArt episode={featured} />}
                </div>
                <div className="feature-copy">
                  <span className="tag">{featured.status === 'published' ? 'Featured episode' : 'Featured concept'}</span>
                  <h3>{featured.title}</h3>
                  <p>{featured.summary}</p>
                  <span className="mono">{episodeMeta(featured)}</span>
                  <button className="btn" type="button" onClick={() => open(featured.id)}>{featured.status === 'published' ? 'Episode details' : 'Explore the episode idea'} <span>↗</span></button>
                </div>
              </article>
            )
            : (
              <div className="empty"><h3>Our first episode is on the way.</h3><p>Follow Jonathan for updates as the show launches.</p><a className="btn" href={PODCAST_HOST_LINKEDIN} target="_blank" rel="noopener">Follow Jonathan ↗</a></div>
            )}
        </section>

        <section className="section archive wrap" id="episodes">
          <div className="section-head">
            <div><span className="mono">02 / The archive</span><h2>Find your next<br />conversation.</h2></div>
            <p>Explore conversations about entrepreneurship, leadership, growth, investing and the people behind the businesses.</p>
          </div>
          <div className="filters">
            <div aria-label="Filter by topic" className="chips" role="group">
              {categories.map((c) => (
                <button key={c} className="chip" type="button" aria-pressed={c === category} onClick={() => setCategory(c)}>{c === 'All' ? 'All topics' : c}</button>
              ))}
            </div>
            <label className="search"><span aria-hidden="true">⌕</span><span className="sr">Search episodes</span><input type="search" placeholder="Search episodes…" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
          </div>
          <p aria-live="polite" className="mono count">{found.length} {noun}{found.length === 1 ? '' : 's'}</p>
          <div className="cards">
            {found.length
              ? found.map((e) => (
                <article key={e.id} className="card">
                  {isPlayable(e)
                    ? <button className="video-card" type="button" aria-label={`Watch ${e.title}`} onClick={() => open(e.id)}><EpisodeArt episode={e} /><span className="yt-play small"><PlayIcon /></span></button>
                    : <EpisodeArt episode={e} />}
                  <div className="card-body">
                    <span className="mono">{episodeMeta(e)}</span>
                    <h3>{e.title}</h3>
                    <p>{e.summary}</p>
                    <button type="button" onClick={() => open(e.id)}>{e.status === 'published' ? 'Watch episode' : 'Explore concept'} <span>↗</span></button>
                  </div>
                </article>
              ))
              : <div className="empty"><h3>No matching episodes.</h3><p>Try another topic or search term.</p><button className="btn light" type="button" onClick={reset}>Clear filters</button></div>}
          </div>
          {PODCAST_DEMO_MODE && !hasPublished && (
            <p className="demo-note">Launch preview: the topics and cover artwork shown here are illustrative episode concepts, not published interviews or confirmed guests.</p>
          )}
        </section>

        <section className="host" id="host">
          <div className="wrap host-grid">
            <div className="host-photo"><img alt="Jonathan Garces" loading="lazy" src={jonathanPhoto} width="480" height="480" /><span className="mono">Your host / Jonathan Garces</span></div>
            <div>
              <span className="mono">03 / Behind the microphone</span>
              <h2>Curiosity first.<br />Business second.</h2>
              <p>I’m Jonathan, founder of Get On A Pod. I also manage done-for-you lead generation at Lead Gen Jay. After years working with businesses across industries, I wanted a space for honest conversations about how people build, grow and lead companies. Every guest brings a different perspective.</p>
              <a className="btn light" href={PODCAST_HOST_LINKEDIN} rel="noopener" target="_blank">Connect with Jonathan ↗</a>
            </div>
          </div>
        </section>
        <div className="wrap">
          <section className="end">
            <div><h3>Come sit across the table.</h3><p>Building something interesting? Whether you run an agency, a family business, an investment firm or something entirely different, I’d love to hear your story.</p></div>
            <a className="btn coral" href={PODCAST_HOST_LINKEDIN} rel="noopener" target="_blank">Be our guest ↗</a>
          </section>
          <footer className="footer">
            <span>© {new Date().getFullYear()} Get On A Pod · Across the Table (working title)</span>
            <Link to="/">Back to Get On A Pod ↗</Link>
            <a href="#top">Back to top ↑</a>
          </footer>
        </div>
      </main>

      <EpisodeDialog episode={episodes.find((e) => e.id === openId) ?? null} onClose={close} />
    </div>
  )
}

export default PodcastShow
