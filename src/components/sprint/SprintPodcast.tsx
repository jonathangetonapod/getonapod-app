import { ArrowUpRight, Play, Youtube } from 'lucide-react'

import { HOME_PODCAST, type HomePodcastEpisode } from '@/lib/homePodcast'

const EpisodeCard = ({ episode, featured = false }: { episode: HomePodcastEpisode; featured?: boolean }) => (
  <a
    className={`podcast-episode${featured ? ' podcast-episode-featured' : ''}`}
    href={`https://www.youtube.com/watch?v=${encodeURIComponent(episode.videoId)}`}
    target="_blank"
    rel="noopener noreferrer"
    aria-label={`Watch ${episode.title} on YouTube (opens in a new tab)`}
  >
    <div className="podcast-thumbnail">
      <img src={`https://i.ytimg.com/vi/${encodeURIComponent(episode.videoId)}/hqdefault.jpg`} alt="" loading="lazy" width="480" height="360" />
      <span className="podcast-play" aria-hidden="true"><Play size={24} fill="currentColor" /></span>
      <span className="podcast-watch"><Youtube size={16} aria-hidden="true" /> Watch on YouTube <ArrowUpRight size={16} aria-hidden="true" /></span>
    </div>
    <div className="podcast-episode-copy">
      <span className="smallcaps">{featured ? 'Featured conversation' : 'From the show'}</span>
      <h3>{episode.title}</h3>
      <p>{episode.description}</p>
    </div>
  </a>
)

export const SprintPodcast = () => {
  const [featured, ...episodes] = HOME_PODCAST.episodes

  return (
    <section className="section podcast-showcase" id="podcast" aria-labelledby="podcast-heading">
      <div className="container">
        <div className="podcast-section-head">
          <div>
            <div className="eyebrow orange"><Youtube size={19} aria-hidden="true" /> {HOME_PODCAST.name || 'Our podcast'}</div>
            <h2 className="display section-title" id="podcast-heading">Start your agency.<br /><em>Learn from theirs.</em></h2>
          </div>
          <div className="podcast-section-intro">
            <p>How agency owners got started, won clients, and built their operations. What worked, what didn’t, and what they’d do differently.</p>
            {HOME_PODCAST.channelUrl && (
              <a className="text-link" href={HOME_PODCAST.channelUrl} target="_blank" rel="noopener noreferrer">Visit our YouTube channel <ArrowUpRight size={17} aria-hidden="true" /></a>
            )}
          </div>
        </div>
        {featured ? (
          <>
            <EpisodeCard episode={featured} featured />
            {episodes.length > 0 && <div className="podcast-episode-grid">{episodes.map((episode) => <EpisodeCard key={episode.videoId} episode={episode} />)}</div>}
          </>
        ) : (
          <div className="podcast-launch">
            <div className="podcast-launch-art" aria-hidden="true">
              <div className="podcast-art-top"><span>GET ON A POD</span><span>ON YOUTUBE</span></div>
              <div className="podcast-art-icon"><Youtube strokeWidth={1.2} /></div>
              <span className="podcast-art-title">Behind<br /><em>the Agency.</em></span>
              <div className="podcast-art-bottom"><span>WITH JONATHAN GARCES</span><span>COMING SOON ↗</span></div>
            </div>
            <div className="podcast-launch-copy">
              <span className="podcast-launch-label"><span aria-hidden="true" /> In the works</span>
              <h3>Build on their experience.</h3>
              <p>Learn from agency owners who have done the work, from landing the first client and setting prices to hiring a team and getting delivery right. Take practical lessons into your own agency and avoid the mistakes they made.</p>
              <blockquote className="podcast-signature-question">“If you had to start again tomorrow, what would your first 30 days look like?”</blockquote>
              <div className="podcast-launch-note"><Youtube size={22} aria-hidden="true" /><span>Coming soon on YouTube.</span></div>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
