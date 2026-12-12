import { episodeThumbnail, youtubeId, type PodcastArt, type PodcastEpisode } from '@/lib/podcastShowContent'

const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 3, strokeLinejoin: 'round' as const }

const SHAPES: Record<PodcastArt, JSX.Element> = {
  factory: (
    <g {...line} transform="translate(0 5)">
      <path d="M76 191V95l50 32V95l50 32V95l58 32v64z" />
      <path d="M234 191h39V66h-25v61M93 151h22v22H93zm45 0h22v22h-22zm45 0h22v22h-22z" />
      <path d="M55 192h239" />
    </g>
  ),
  keys: (
    <g {...line}>
      <circle cx="142" cy="111" r="34" />
      <circle cx="142" cy="111" r="13" />
      <path d="M165 136l81 81 15-15-12-12 10-10-13-13-10 10-52-52M142 69v-18" />
    </g>
  ),
  wave: (
    <g {...line}>
      <path d="M50 144h30l22-50 24 103 26-124 25 149 26-123 23 91 18-46h65" />
      <circle cx="180" cy="144" r="102" strokeDasharray="4 7" />
    </g>
  ),
  blueprint: (
    <g {...line}>
      <path d="M77 76h200v139H77zM77 120h200M147 76v139M210 120v95M147 166h63" />
      <path d="M68 65h218M68 226h218M61 76v139" strokeDasharray="5 6" />
      <circle cx="244" cy="168" r="13" />
    </g>
  ),
  orbit: (
    <g {...line}>
      <circle cx="180" cy="144" r="28" />
      <ellipse cx="180" cy="144" rx="110" ry="53" transform="rotate(35 180 144)" />
      <ellipse cx="180" cy="144" rx="110" ry="53" transform="rotate(-35 180 144)" />
      <circle cx="88" cy="84" r="9" fill="currentColor" />
      <circle cx="271" cy="83" r="9" fill="currentColor" />
      <circle cx="180" cy="144" r="8" fill="currentColor" />
    </g>
  ),
  road: (
    <g {...line}>
      <path d="M54 212C90 140 155 206 181 126S244 76 306 59M74 230c40-70 104-17 129-95s63-54 120-57" />
      <path d="M64 221C105 149 166 212 192 130S255 76 315 69" strokeDasharray="10 9" />
      <circle cx="180" cy="144" r="103" strokeDasharray="3 8" />
    </g>
  ),
}

/** Episode cover: the YouTube thumbnail when there is one, otherwise an illustrated card. */
export const EpisodeArt = ({ episode }: { episode: PodcastEpisode }) => {
  const thumbnail = episodeThumbnail(episode)
  return (
    <div className={`art ${episode.theme}`}>
      {thumbnail
        ? <img src={thumbnail} alt={episode.title} loading="lazy" />
        : (
          <svg viewBox="0 0 360 260" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
            <circle cx="180" cy="142" r="113" fill="none" stroke="currentColor" opacity=".15" strokeWidth="1" />
            {SHAPES[episode.art] ?? SHAPES.wave}
          </svg>
        )}
      <div className="art-label"><span>{episode.status === 'published' ? 'Episode' : 'Concept'}</span><span>{episode.sector}</span></div>
      {!thumbnail && <div className="art-title">Across<br />the Table.</div>}
    </div>
  )
}

export const PlayIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l12-7z" fill="currentColor" /></svg>
)

/** Click-to-load YouTube player: nothing from YouTube loads until the visitor presses play. */
export const EpisodePlayer = ({ episode, playing, onPlay }: { episode: PodcastEpisode; playing: boolean; onPlay: () => void }) => {
  const id = youtubeId(episode.videoUrl)
  if (!id) return null
  return (
    <>
      <div className="yt-player">
        {playing
          ? (
            <iframe
              title={`Play ${episode.title} on YouTube`}
              src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1`}
              allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen; web-share"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          )
          : (
            <button className="yt-cover" type="button" aria-label={`Play ${episode.title} on YouTube`} onClick={onPlay}>
              <EpisodeArt episode={episode} />
              <span className="yt-play"><PlayIcon /></span>
              <span className="yt-caption">WATCH FULL EPISODE · YOUTUBE</span>
            </button>
          )}
      </div>
      <div className="yt-fallback"><span>Video not playing?</span> <a href={`https://www.youtube.com/watch?v=${id}`} target="_blank" rel="noopener noreferrer">Watch on YouTube ↗</a></div>
    </>
  )
}
