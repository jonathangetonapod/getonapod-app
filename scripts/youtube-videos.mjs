const CHANNEL_ID = 'UC-dDWWKicTzfkGDbl6VehnQ'
const HOUR = 60 * 60 * 1000

/** One refresh per process at a time; never expose the API key or upstream errors. */
export function createYoutubeFeed({ apiKey, fetchImpl = globalThis.fetch, now = Date.now }) {
  let cached = []
  let nextRefresh = 0
  let pending
  const get = async (resource, params) => {
    const url = new URL(`https://www.googleapis.com/youtube/v3/${resource}`)
    url.search = new URLSearchParams({ ...params, key: apiKey }).toString()
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(8000) })
    if (!response.ok) throw new Error('YouTube unavailable')
    return response.json()
  }
  const refresh = async () => {
    try {
      const channels = await get('channels', { part: 'contentDetails', id: CHANNEL_ID })
      const playlistId = channels.items?.[0]?.contentDetails?.relatedPlaylists?.uploads
      if (!playlistId) throw new Error('Missing channel')
      const playlist = await get('playlistItems', { part: 'contentDetails', playlistId, maxResults: '50' })
      const ids = (playlist.items ?? []).map(item => item.contentDetails?.videoId).filter(id => /^[\w-]{11}$/.test(id ?? ''))
      if (!ids.length) {
        cached = []
      } else {
        const videos = await get('videos', { part: 'snippet,status', id: ids.join(',') })
        const eligible = new Map((videos.items ?? []).filter(video =>
          video.snippet?.channelId === CHANNEL_ID && video.status?.privacyStatus === 'public' && video.status?.embeddable === true && video.snippet?.liveBroadcastContent === 'none'
        ).map(video => [video.id, video]))
        cached = ids.filter(id => eligible.has(id)).slice(0, 24).map(id => {
          const video = eligible.get(id)
          return { videoId: id, title: video.snippet.title, description: '' }
        })
      }
      nextRefresh = now() + HOUR
    } catch {
      nextRefresh = now() + 5 * 60 * 1000
    }
    return { episodes: cached }
  }
  return async () => {
    if (!apiKey || now() < nextRefresh) return { episodes: cached }
    if (!pending) pending = refresh().finally(() => { pending = undefined })
    return pending
  }
}
