import { fireEvent, render, screen, within } from '@testing-library/react'
import { HelmetProvider } from 'react-helmet-async'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import PodcastShow from './PodcastShow'
import {
  episodeThumbnail,
  PODCAST_EPISODES,
  visiblePodcastEpisodes,
  youtubeId,
  type PodcastEpisode,
} from '@/lib/podcastShowContent'

const renderPage = () => render(
  <HelmetProvider>
    <MemoryRouter initialEntries={['/podcast']}><PodcastShow /></MemoryRouter>
  </HelmetProvider>,
)

describe('PodcastShow', () => {
  it('introduces the show and labels every episode as a concept before launch', () => {
    renderPage()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Acrossthe Table.')
    expect(screen.getByText('Coming soon')).toBeInTheDocument()
    expect(screen.getByText(`${PODCAST_EPISODES.length} episode concepts`)).toBeInTheDocument()
    expect(screen.getByText(/illustrative episode concepts, not published interviews/u)).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/—/u)
  })

  it('filters the archive by topic and search', () => {
    renderPage()
    const archive = document.getElementById('episodes')
    fireEvent.click(within(archive).getByRole('button', { name: 'Investing' }))
    expect(within(archive).getByText('1 episode concept')).toBeInTheDocument()
    expect(within(archive).getByRole('heading', { name: 'The relationships behind the deal.' })).toBeInTheDocument()

    fireEvent.click(within(archive).getByRole('button', { name: 'All topics' }))
    fireEvent.change(within(archive).getByPlaceholderText('Search episodes…'), { target: { value: 'nothing matches this' } })
    expect(within(archive).getByText('No matching episodes.')).toBeInTheDocument()
    fireEvent.click(within(archive).getByRole('button', { name: 'Clear filters' }))
    expect(within(archive).getByText(`${PODCAST_EPISODES.length} episode concepts`)).toBeInTheDocument()
  })

  it('opens an episode in the notes dialog and puts it in the address', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /Explore the episode idea/u }))
    const dialog = document.querySelector('dialog')
    expect(within(dialog).getByRole('heading', { name: PODCAST_EPISODES[0].title, hidden: true })).toBeInTheDocument()
    expect(within(dialog).getByText('Questions we would ask')).toBeInTheDocument()
    expect(window.location.hash).toBe(`#episode=${PODCAST_EPISODES[0].id}`)
  })

  it('links home with the router rather than a full reload', () => {
    renderPage()
    expect(screen.getByRole('link', { name: 'For M&A firms ↗' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: 'Back to Get On A Pod ↗' })).toHaveAttribute('href', '/')
  })
})

describe('podcastShowContent', () => {
  const published = (overrides: Partial<PodcastEpisode>): PodcastEpisode => ({
    ...PODCAST_EPISODES[0],
    status: 'published',
    ...overrides,
  })

  it('reads YouTube ids only from YouTube addresses', () => {
    expect(youtubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ')
    expect(youtubeId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ')
    expect(youtubeId('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ')
    expect(youtubeId('https://evil.example/watch?v=dQw4w9WgXcQ')).toBe('')
    expect(youtubeId('javascript:alert(1)')).toBe('')
    expect(youtubeId('https://www.youtube.com/watch?v=short')).toBe('')
  })

  it('shows published episodes newest first and hides the concepts once one is published', () => {
    const older = published({ id: 'older', date: '2027-01-01' })
    const newer = published({ id: 'newer', date: '2027-02-01' })
    expect(visiblePodcastEpisodes([...PODCAST_EPISODES, older, newer]).map((e) => e.id)).toEqual(['newer', 'older'])
    expect(visiblePodcastEpisodes(PODCAST_EPISODES, false)).toEqual([])
  })

  it('uses the YouTube thumbnail for a published video', () => {
    expect(episodeThumbnail(published({ videoUrl: 'https://youtu.be/dQw4w9WgXcQ' }))).toBe('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg')
    expect(episodeThumbnail(PODCAST_EPISODES[0])).toBe('')
  })
})
