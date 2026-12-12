/**
 * /podcast: 'Across the Table', a Get On A Pod original hosted by Jonathan.
 *
 * To publish an episode: add it below with status 'published', a date and a
 * YouTube videoUrl (any youtube.com, youtu.be or youtube-nocookie link), and
 * set PODCAST_DEMO_MODE to false. While nothing is published the page shows
 * the illustrative episode concepts, clearly labelled as such.
 */

export const PODCAST_PATH = '/podcast'
export const PODCAST_HOST_LINKEDIN = 'https://www.linkedin.com/in/jonathan-garces/'
export const PODCAST_DEMO_MODE = true

export const PODCAST_SEO = {
  title: 'Across the Table | A Get On A Pod Original Podcast',
  description: 'Conversations with founders, business owners, investors and operators across industries, hosted by Jonathan Garces of Get On A Pod.',
}

export type PodcastArt = 'factory' | 'keys' | 'wave' | 'blueprint' | 'orbit' | 'road'
export type PodcastTheme = 'coral' | 'yellow' | 'lilac' | 'dark' | 'peach' | 'cream'

export interface PodcastEpisode {
  id: string
  title: string
  category: string
  sector: string
  theme: PodcastTheme
  art: PodcastArt
  summary: string
  questions: string[]
  status: 'concept' | 'published'
  guest?: string
  /** ISO date, e.g. 2027-01-15. */
  date?: string
  duration?: string
  videoUrl?: string
  audioUrl?: string
  spotifyUrl?: string
  appleUrl?: string
  thumbnailUrl?: string
  notes?: string
  transcript?: string
}

export const PODCAST_EPISODES: PodcastEpisode[] = [
  {
    id: 'second-facility',
    title: 'The decision to build a second facility.',
    category: 'Growth',
    sector: 'Manufacturing',
    theme: 'coral',
    art: 'factory',
    summary: 'What changes when a founder goes from running one operation to building a business that can run across multiple sites?',
    questions: ['What made the timing right to expand?', 'Which decisions could you no longer make yourself?', 'What would you do differently at the next facility?'],
    status: 'concept',
  },
  {
    id: 'next-generation',
    title: 'When the next generation takes the keys.',
    category: 'Ownership',
    sector: 'Family business',
    theme: 'yellow',
    art: 'keys',
    summary: 'A conversation about preparing a family business for new leadership without losing what made it successful.',
    questions: ['When did you begin discussing succession?', 'Which responsibilities were hardest to hand over?', 'What should the next generation preserve?'],
    status: 'concept',
  },
  {
    id: 'culture-at-scale',
    title: 'Growing without losing the culture.',
    category: 'Leadership',
    sector: 'Commercial services',
    theme: 'lilac',
    art: 'wave',
    summary: 'How an owner thinks about hiring, delegation and customer relationships as a service business grows.',
    questions: ['What changed when you stopped knowing every employee?', 'How do new leaders learn your standards?', 'Which habits helped you protect customer trust?'],
    status: 'concept',
  },
  {
    id: 'next-big-contract',
    title: 'The contract you decided not to take.',
    category: 'Growth',
    sector: 'Construction',
    theme: 'dark',
    art: 'blueprint',
    summary: 'A look at the trade-offs behind choosing the right projects, rather than simply chasing a bigger backlog.',
    questions: ['Which projects are worth walking away from?', 'How do you evaluate risk before bidding?', 'What has experience taught you about profitable growth?'],
    status: 'concept',
  },
  {
    id: 'founder-to-leader',
    title: 'Making yourself less essential.',
    category: 'Leadership',
    sector: 'Business services',
    theme: 'peach',
    art: 'orbit',
    summary: 'The shift from being the person who makes every decision to building a team that can make good decisions independently.',
    questions: ['What was the first responsibility you delegated?', 'How did you learn to trust your team?', 'What does your role look like today?'],
    status: 'concept',
  },
  {
    id: 'long-game',
    title: 'Building a business for the long game.',
    category: 'Ownership',
    sector: 'Specialty distribution',
    theme: 'cream',
    art: 'road',
    summary: 'An owner’s perspective on the decisions that build resilience, continuity and long-term value.',
    questions: ['Which investments mattered most over time?', 'How do you think about business continuity?', 'What do you wish more people understood about your industry?'],
    status: 'concept',
  },
  {
    id: 'agency-owner',
    title: 'From freelancer to agency owner.',
    category: 'Growth',
    sector: 'Marketing agencies',
    theme: 'coral',
    art: 'orbit',
    summary: 'The decisions behind building a team, finding the right clients and creating a business beyond yourself.',
    questions: ['What was the first hire that changed your business?', 'How did you find your first repeatable acquisition channel?', 'What would you do differently today?'],
    status: 'concept',
  },
  {
    id: 'dealmaker',
    title: 'The relationships behind the deal.',
    category: 'Investing',
    sector: 'M&A advisory',
    theme: 'lilac',
    art: 'keys',
    summary: 'How an advisor develops trust with founders and learns to recognize the right opportunity.',
    questions: ['How did your last few relationships begin?', 'What makes an introduction valuable?', 'What have founders taught you about timing?'],
    status: 'concept',
  },
  {
    id: 'software-founder',
    title: 'Building what people actually need.',
    category: 'Entrepreneurship',
    sector: 'Technology',
    theme: 'yellow',
    art: 'blueprint',
    summary: 'A conversation about finding a problem worth solving, listening to customers and making hard product decisions.',
    questions: ['How did you validate the original idea?', 'What customer feedback changed your direction?', 'What did you stop building?'],
    status: 'concept',
  },]

/** Published episodes newest first; the concepts only while nothing is published (and demo mode is on). */
export const visiblePodcastEpisodes = (episodes = PODCAST_EPISODES, demoMode = PODCAST_DEMO_MODE) => {
  const published = episodes
    .filter((e) => e.status === 'published')
    .sort((a, b) => (Date.parse(b.date ?? '') || 0) - (Date.parse(a.date ?? '') || 0))
  if (published.length) return published
  return demoMode ? episodes.filter((e) => e.status === 'concept') : []
}

export const safeHttpUrl = (value?: string) => {
  if (!value) return ''
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : ''
  } catch {
    return ''
  }
}

const YOUTUBE_HOSTS = ['www.youtube.com', 'youtube.com', 'm.youtube.com', 'www.youtube-nocookie.com', 'youtube-nocookie.com']

export const youtubeId = (value?: string) => {
  if (!value) return ''
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return ''
    const parts = url.pathname.split('/').filter(Boolean)
    let id = ''
    if (url.hostname === 'youtu.be') id = parts[0]
    else if (YOUTUBE_HOSTS.includes(url.hostname)) {
      if (url.pathname === '/watch') id = url.searchParams.get('v') ?? ''
      else if (['embed', 'shorts', 'live'].includes(parts[0])) id = parts[1]
    }
    return /^[A-Za-z0-9_-]{11}$/u.test(id ?? '') ? id : ''
  } catch {
    return ''
  }
}

export const episodeThumbnail = (episode: PodcastEpisode) => {
  const id = youtubeId(episode.videoUrl)
  return safeHttpUrl(episode.thumbnailUrl) || (episode.status === 'published' && id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : '')
}

export const episodeMeta = (episode: PodcastEpisode) =>
  [episode.guest, episode.duration, episode.date].filter(Boolean).join(' · ') || `${episode.category} / ${episode.sector}`
