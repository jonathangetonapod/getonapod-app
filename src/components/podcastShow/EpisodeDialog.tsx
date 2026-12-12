import { useEffect, useRef, useState } from 'react'

import { episodeMeta, safeHttpUrl, youtubeId, type PodcastEpisode } from '@/lib/podcastShowContent'

import { EpisodeArt, EpisodePlayer } from './EpisodeArt'

interface EpisodeDialogProps {
  episode: PodcastEpisode | null
  onClose: () => void
}

/** Episode notes in a native modal dialog (focus trap, Esc and backdrop close come with it). */
export const EpisodeDialog = ({ episode, onClose }: EpisodeDialogProps) => {
  const ref = useRef<HTMLDialogElement>(null)
  const [playing, setPlaying] = useState(false)
  const [copyStatus, setCopyStatus] = useState('')

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    setPlaying(false)
    setCopyStatus('')
    if (episode && !dialog.open) dialog.showModal?.()
    if (!episode && dialog.open) dialog.close?.()
  }, [episode])

  const published = episode?.status === 'published'
  const links = episode
    ? ([['Watch on YouTube', episode.videoUrl], ['Listen on Spotify', episode.spotifyUrl], ['Listen on Apple Podcasts', episode.appleUrl]] as const)
      .map(([label, url]) => [label, safeHttpUrl(url)] as const)
      .filter(([, url]) => url)
    : []
  const audio = safeHttpUrl(episode?.audioUrl)

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopyStatus('Link copied.')
    } catch {
      setCopyStatus('Copy the address from your browser to share this episode.')
    }
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby="detail-title"
      className="modal"
      onClose={onClose}
      onClick={(event) => { if (event.target === ref.current) ref.current?.close() }}
    >
      <div className="modal-bar"><span className="mono">Across the Table / Episode notes</span><button aria-label="Close episode" className="close" type="button" onClick={() => ref.current?.close()}>×</button></div>
      {episode && (
        <div className="detail">
          <span className="tag">{published ? 'Published episode' : 'Illustrative episode concept'}</span>
          <h2 id="detail-title">{episode.title}</h2>
          <span className="mono">{episodeMeta(episode)}</span>
          {published && youtubeId(episode.videoUrl)
            ? <EpisodePlayer episode={episode} playing={playing} onPlay={() => setPlaying(true)} />
            : <EpisodeArt episode={episode} />}
          <p>{episode.summary}</p>
          {published
            ? (
              <div className="media">
                {audio && <audio controls preload="none" src={audio} />}
                {links.map(([label, url]) => <a key={label} className="btn light" href={url} target="_blank" rel="noopener">{label} ↗</a>)}
              </div>
            )
            : <p className="demo-note">This is a proposed interview topic, not a recorded or scheduled episode.</p>}
          {episode.notes && <><h3>Show notes</h3><p style={{ whiteSpace: 'pre-wrap' }}>{episode.notes}</p></>}
          {episode.questions.length > 0 && (
            <>
              <h3>{published ? 'Conversation topics' : 'Questions we would ask'}</h3>
              <ul>{episode.questions.map((q) => <li key={q}>{q}</li>)}</ul>
            </>
          )}
          {episode.transcript && <details><summary>Read transcript</summary><p style={{ whiteSpace: 'pre-wrap' }}>{episode.transcript}</p></details>}
          <button className="btn light" type="button" onClick={copyLink}>Copy episode link ↗</button>
          <span aria-live="polite" style={{ display: 'block', marginTop: 8, fontSize: 13 }}>{copyStatus}</span>
        </div>
      )}
    </dialog>
  )
}
