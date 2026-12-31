export interface HomePodcastEpisode {
  /** The 11-character ID from the episode's YouTube URL. */
  videoId: string
  title: string
  description: string
}

/** Add the YouTube channel URL and published episodes when the show launches. */
export const HOME_PODCAST: {
  name: string | null
  channelUrl: string | null
  episodes: HomePodcastEpisode[]
} = {
  name: 'Behind the Agency',
  channelUrl: 'https://www.youtube.com/@jonathan.garces06',
  episodes: [],
}
