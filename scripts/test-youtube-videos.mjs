import assert from 'node:assert/strict'
import { createYoutubeFeed } from './youtube-videos.mjs'

let time = 1000
let calls = 0
let fail = false
const channel = 'UC-dDWWKicTzfkGDbl6VehnQ'
const feed = createYoutubeFeed({ apiKey: 'test-key', now: () => time, fetchImpl: async url => {
  calls++
  if (fail) throw new Error('upstream failed')
  const resource = url.pathname.split('/').at(-1)
  const payloads = {
    channels: { items: [{ contentDetails: { relatedPlaylists: { uploads: 'uploads' } } }] },
    playlistItems: { items: ['example0001', 'example0002', 'example0003'].map(videoId => ({ contentDetails: { videoId } })) },
    videos: { items: [
      { id: 'example0001', snippet: { channelId: channel, title: 'Newest', liveBroadcastContent: 'none' }, status: { privacyStatus: 'public', embeddable: true } },
      { id: 'example0002', snippet: { channelId: channel, title: 'Blocked', liveBroadcastContent: 'none' }, status: { privacyStatus: 'public', embeddable: false } },
      { id: 'example0003', snippet: { channelId: channel, title: 'Private', liveBroadcastContent: 'none' }, status: { privacyStatus: 'private', embeddable: true } },
    ] },
  }
  return { ok: true, json: async () => payloads[resource] }
} })
const [first, simultaneous] = await Promise.all([feed(), feed()])
assert.deepEqual(first, simultaneous)
assert.equal(calls, 3)
assert.deepEqual(first.episodes.map(e => e.videoId), ['example0001'])
await feed()
assert.equal(calls, 3)
time += 3600001
fail = true
assert.deepEqual(await feed(), first)
assert.equal(calls, 4)
await feed()
assert.equal(calls, 4)
assert.deepEqual(await createYoutubeFeed({})(), { episodes: [] })
assert.ok(!JSON.stringify(first).includes('test-key'))
console.log('YouTube feed: cache, concurrency, filtering, stale fallback, and missing key passed')

const { createProductionServer } = await import('./serve-production.mjs')
const server = createProductionServer({ youtubeApiKey: '' })
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
try {
  const endpoint = `http://127.0.0.1:${server.address().port}/api/youtube/videos`
  const response = await fetch(endpoint)
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type'), /application\/json/)
  assert.deepEqual(await response.json(), { episodes: [] })
  const head = await fetch(endpoint, { method: 'HEAD' })
  assert.equal(await head.text(), '')
  const post = await fetch(endpoint, { method: 'POST' })
  assert.equal(post.status, 405)
  assert.equal(post.headers.get('allow'), 'GET, HEAD')
  console.log('YouTube endpoint: GET, HEAD, and method restrictions passed')
} finally {
  await new Promise(resolve => server.close(resolve))
}
