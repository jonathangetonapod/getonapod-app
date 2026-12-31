import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOME_PODCAST } from '@/lib/homePodcast'
import { SprintPodcast } from './SprintPodcast'

const originalEpisodes = HOME_PODCAST.episodes

beforeEach(() => { vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ episodes: [] }) })) })
afterEach(() => { HOME_PODCAST.episodes = originalEpisodes; vi.unstubAllGlobals() })

describe('SprintPodcast', () => {
  it('replaces the fallback with channel uploads', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ episodes: [
      { videoId: 'example0004', title: 'Latest channel upload', description: '' },
    ] }) }))
    render(<SprintPodcast />)
    await waitFor(() => expect(screen.getByTitle('Latest channel upload')).toBeInTheDocument())
    expect(screen.queryByTitle('watch this before you give up')).not.toBeInTheDocument()
  })

  it('keeps the launch panel when there are no published episodes', () => {
    HOME_PODCAST.episodes = []
    render(<SprintPodcast />)
    expect(screen.getByText('Meet the owners we want to work with.')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Podcast videos' })).not.toBeInTheDocument()
  })

  it('embeds valid episodes without autoplay and offers carousel navigation', () => {
    HOME_PODCAST.episodes = [
      { videoId: 'example0001', title: 'First conversation', description: 'First episode description' },
      { videoId: 'example0002', title: 'Second conversation', description: 'Second episode description' },
      { videoId: 'invalid', title: 'Invalid video', description: '' },
    ]
    render(<SprintPodcast />)
    const frame = screen.getByTitle('First conversation')
    expect(frame).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/example0001?playsinline=1&rel=0')
    expect(frame).toHaveAttribute('loading', 'lazy')
    expect(frame).toHaveAttribute('allowfullscreen')
    expect(screen.getByTitle('Second conversation')).toBeInTheDocument()
    expect(screen.queryByTitle('Invalid video')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next videos' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous videos' })).toBeInTheDocument()
  })
})
