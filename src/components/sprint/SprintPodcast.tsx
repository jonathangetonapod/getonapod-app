import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Play, Youtube } from 'lucide-react'

import { HOME_PODCAST, type HomePodcastEpisode } from '@/lib/homePodcast'

const EpisodeCard = ({ episode, playing, onPlay }: { episode: HomePodcastEpisode; playing: boolean; onPlay: () => void }) => (
  <article className="podcast-episode">
    <div className="podcast-video">
      {playing ? <iframe
        src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(episode.videoId)}?playsinline=1&rel=0`}
        title={episode.title}
        loading="lazy"
        allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      /> : <button className="podcast-video-preview" type="button" onClick={onPlay} aria-label={`Play ${episode.title}`}>
        <img src={`https://i.ytimg.com/vi/${episode.videoId}/hqdefault.jpg`} alt="" loading="lazy" width="480" height="360" />
        <span className="podcast-play-icon"><Play size={22} fill="currentColor" aria-hidden="true" /></span>
        <span className="podcast-preview-label">Watch here</span>
      </button>}
    </div>
    <div className="podcast-episode-copy">
      <span className="smallcaps">From Jonathan’s channel</span>
      <h3 title={episode.title}>{episode.title}</h3>
      {episode.description && <p>{episode.description}</p>}
      <a className="text-link" href={`https://www.youtube.com/watch?v=${encodeURIComponent(episode.videoId)}`} target="_blank" rel="noopener noreferrer">Watch on YouTube <ArrowUpRight size={16} aria-hidden="true" /></a>
    </div>
  </article>
)

const EpisodeCarousel = ({ episodes }: { episodes: HomePodcastEpisode[] }) => {
  const track = useRef<HTMLDivElement>(null)
  const [playingId, setPlayingId] = useState<string | null>(null)
  const [position, setPosition] = useState({ first: 1, last: 1, atStart: true, atEnd: false })
  useEffect(() => {
    const element = track.current
    if (!element) return
    const update = () => {
      const bounds = element.getBoundingClientRect()
      const cards = Array.from(element.children)
      const visible = cards.map((card, index) => ({ rect: card.getBoundingClientRect(), index }))
        .filter(({ rect }) => rect.left >= bounds.left - 5 && rect.right <= bounds.right + 5)
      setPosition({
        first: (visible[0]?.index ?? 0) + 1,
        last: (visible.at(-1)?.index ?? 0) + 1,
        atStart: element.scrollLeft <= 5,
        atEnd: element.scrollLeft >= element.scrollWidth - element.clientWidth - 5,
      })
    }
    update()
    element.addEventListener('scroll', update, { passive: true })
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => { element.removeEventListener('scroll', update); observer.disconnect() }
  }, [episodes])
  const move = (direction: number) => {
    const element = track.current
    if (!element) return
    const card = element.firstElementChild as HTMLElement | null
    const step = (card?.offsetWidth ?? element.clientWidth) + 24
    const visibleCount = Math.max(1, Math.floor((element.clientWidth + 24) / step))
    element.scrollBy({ left: direction * step * visibleCount, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }

  return (
    <>
      <div className="podcast-browse">
        <div><span className="smallcaps">Latest from the channel</span><p id="podcast-browse-help">Pick a conversation. Press play.</p></div>
        {episodes.length > 1 && <div className="podcast-browse-controls">
          <span className="podcast-position" aria-live="polite">{position.first === position.last ? position.first : `${position.first}–${position.last}`} / {episodes.length}</span>
          <button disabled={position.atStart} type="button" aria-label="Previous videos" aria-controls="podcast-videos" onClick={() => move(-1)}><ArrowLeft size={20} /></button>
          <button disabled={position.atEnd} type="button" aria-label="Next videos" aria-controls="podcast-videos" onClick={() => move(1)}><ArrowRight size={20} /></button>
        </div>}
      </div>
      <div ref={track} id="podcast-videos" className="podcast-carousel" role="region" aria-label="Podcast videos" aria-describedby="podcast-browse-help" tabIndex={0}>
        {episodes.map((episode) => <EpisodeCard key={episode.videoId} episode={episode} playing={playingId === episode.videoId} onPlay={() => setPlayingId(episode.videoId)} />)}
      </div>
      <div className="podcast-library-footer"><span>New videos appear here automatically.</span>{HOME_PODCAST.channelUrl && <a className="text-link" href={`${HOME_PODCAST.channelUrl}/videos`} target="_blank" rel="noopener noreferrer">Explore the full channel <ArrowUpRight size={16} aria-hidden="true" /></a>}</div>
    </>
  )
}

export const SprintPodcast = () => {
  const [channelEpisodes, setChannelEpisodes] = useState<HomePodcastEpisode[]>(HOME_PODCAST.episodes)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/youtube/videos', { signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        if (controller.signal.aborted || !Array.isArray(data?.episodes)) return
        const valid = data.episodes.filter((episode: HomePodcastEpisode) =>
          episode && typeof episode.videoId === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(episode.videoId) && typeof episode.title === 'string' && typeof episode.description === 'string'
        ).slice(0, 24)
        if (valid.length > 0) setChannelEpisodes(valid)
      })
      .catch(() => { /* Keep the curated video if the feed is unavailable. */ })
    return () => controller.abort()
  }, [])
  const episodes = channelEpisodes.filter((episode) => /^[a-zA-Z0-9_-]{11}$/.test(episode.videoId))

  return (
    <section className="section podcast-showcase" id="podcast" aria-labelledby="podcast-heading">
      <div className="container">
        <div className="podcast-section-head">
          <div>
            <div className="eyebrow orange"><Youtube size={19} aria-hidden="true" /> {HOME_PODCAST.name || 'Our podcast'}</div>
            <h2 className="display section-title" id="podcast-heading">Our own GTM channel.<br /><em>Built for HireVela.</em></h2>
          </div>
          <div className="podcast-section-intro">
            <p>We’re applying the Get On A Pod method to our other company, <a className="podcast-vela-link" href="https://hirevela.com/" target="_blank" rel="noopener noreferrer">HireVela <ArrowUpRight size={14} aria-hidden="true" /></a>. Behind the Agency brings agency owners into conversations about growth, teams and the work behind their businesses.</p>
            {HOME_PODCAST.channelUrl && (
              <a className="text-link" href={HOME_PODCAST.channelUrl} target="_blank" rel="noopener noreferrer">Visit our YouTube channel <ArrowUpRight size={17} aria-hidden="true" /></a>
            )}
          </div>
        </div>
        {episodes.length > 0 ? (
          <EpisodeCarousel episodes={episodes} />
        ) : (
          <div className="podcast-launch">
            <div className="podcast-launch-art" aria-hidden="true">
              <div className="podcast-art-top"><span>A HIREVELA PODCAST</span><span>ON YOUTUBE</span></div>
              <div className="podcast-art-icon"><Youtube strokeWidth={1.2} /></div>
              <span className="podcast-art-title">Behind<br /><em>the Agency.</em></span>
              <div className="podcast-art-bottom"><span>WITH JONATHAN GARCES</span><span>COMING SOON ↗</span></div>
            </div>
            <div className="podcast-launch-copy">
              <span className="podcast-launch-label"><span aria-hidden="true" /> In the works</span>
              <h3>Meet the owners we want to work with.</h3>
              <p>HireVela helps businesses hire professionals from Latin America. Our show gives us a way to meet agency owners, understand where their teams need support and follow up when there’s a hiring fit.</p>
              <blockquote className="podcast-signature-question">“What’s the next hire that would let you step out of day-to-day delivery?”</blockquote>
              <div className="podcast-launch-note"><Youtube size={22} aria-hidden="true" /><span>Launching soon on YouTube. Our own GTM use case.</span></div>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
