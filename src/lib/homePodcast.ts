export interface HomePodcastEpisode {
  /** The 11-character ID from the episode's YouTube URL. */
  videoId: string
  title: string
  description: string
}

/** Curated videos displayed in the homepage YouTube showcase. */
export const HOME_PODCAST: {
  name: string | null
  channelUrl: string | null
  episodes: HomePodcastEpisode[]
} = {
  name: 'Behind the Agency',
  channelUrl: 'https://www.youtube.com/@jonathan.garces06',
  episodes: [
    {
      videoId: 'nPJCOwODNlg',
      title: 'watch this before you give up',
      description: 'A video from Jonathan Garces. Watch here or visit the channel for more.',
    },
  ],
}
