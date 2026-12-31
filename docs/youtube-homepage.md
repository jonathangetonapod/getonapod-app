# Homepage YouTube videos

The homepage reads `/api/youtube/videos` from the production Node server. It uses
Jonathan's channel ID `UC-dDWWKicTzfkGDbl6VehnQ` and its uploads playlist to select
the 24 latest eligible public videos. No manual playlist maintenance is needed.
Private videos, videos with embedding disabled, and upcoming or live broadcasts
are excluded. Published Shorts may appear along with regular uploads.

## One-time hosting setup

Enable **YouTube Data API v3** in a Google Cloud project. Create an API key and
restrict it to that API. Set `YOUTUBE_API_KEY` in the Railway service's server
variables, then redeploy. Do not prefix the key with `VITE_` or commit it.

Deploy the code containing the feed endpoint and carousel. Confirm
`https://getonapod.com/api/youtube/videos` returns an `episodes` array with the
channel's uploads. A missing key or an initial upstream failure returns an empty
array; the homepage retains its curated video from `src/lib/homePodcast.ts`.

## Refresh behavior

The server refreshes on the first request after an hour has elapsed, rather than
running a scheduled job. Concurrent requests share a refresh. An upstream error
retains the last successful in-memory results and retries after five minutes.
The cache resets when the server restarts. Public HTTP responses cache for one
minute. An already-open page checks again on reload or a new visit.

The website embeds YouTube players; it does not download video files. Embeds use
YouTube's privacy-enhanced domain, click-to-load players, inline playback, and no autoplay. Only one player is mounted at a time.

Local Vite previews retain the curated fallback because the Node endpoint runs
in production. Use `npm run build` followed by `npm start` to test the full feed.

Validation: `node scripts/test-youtube-videos.mjs` and
`npx vitest run src/components/sprint/SprintPodcast.test.tsx`.
