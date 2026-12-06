export interface ApprovalShareMessageInput {
  url: string
  clientName: string
  contactPerson?: string | null
  agencyName?: string | null
  podcastCount: number
  reviewedCount: number
  /** Names of the shows this link opens on. Empty or absent means the whole list. */
  showNames?: string[]
}

/** The approval page's own name for its "only these shows" query parameter. */
export const SHARED_SHOWS_PARAM = 'shows'
/** More than this many shows is the whole list, not a hand-picked few. */
export const MAX_SHARED_SHOWS = 50

/**
 * The approval link narrowed to particular shows. The slug is still the only
 * credential; the ids only choose which of that client's shows open first.
 */
export const approvalShareUrl = (baseUrl: string, podcastIds: string[] = []) => {
  const ids = Array.from(new Set(podcastIds.map((id) => id.trim()).filter(Boolean))).slice(0, MAX_SHARED_SHOWS)
  if (ids.length === 0) return baseUrl
  const url = new URL(baseUrl, 'https://placeholder.invalid')
  url.searchParams.set(SHARED_SHOWS_PARAM, ids.join(','))
  return baseUrl.startsWith('/') ? `${url.pathname}${url.search}` : url.toString()
}

/** The ids a shared link asks for, in the order it lists them. */
export const sharedShowIdsFrom = (value: string | null | undefined) =>
  Array.from(new Set((value || '').split(',').map((id) => id.trim()).filter(Boolean))).slice(0, MAX_SHARED_SHOWS)

const firstNameOf = (contactPerson: string | null | undefined, clientName: string) =>
  (contactPerson || clientName).trim().split(/\s+/u)[0] || 'there'

/** The ready-to-send note: who it is from, what to do, and the link. */
export const approvalShareMessage = ({
  url,
  clientName,
  contactPerson,
  agencyName,
  podcastCount,
  reviewedCount,
  showNames = [],
}: ApprovalShareMessageInput) => {
  const agency = agencyName?.trim()
  const greeting = `Hi ${firstNameOf(contactPerson, clientName)},`
  if (showNames.length > 0) {
    const intro = showNames.length === 1
      ? `Here is a podcast${agency ? ` ${agency} picked` : ''} for you to look at:`
      : `Here are ${showNames.length} podcasts${agency ? ` ${agency} picked` : ''} for you to look at:`
    return [
      greeting,
      '',
      intro,
      ...showNames.map((name) => `- ${name}`),
      '',
      `Open the link to see ${showNames.length === 1 ? 'the show\'s' : 'each show\'s'} audience, rating and why it fits you, then tap Interested or Not a fit. No login needed, and you can change your mind any time.`,
      '',
      url,
    ].join('\n')
  }
  const toReview = Math.max(0, podcastCount - reviewedCount)
  const opening = reviewedCount > 0 && toReview > 0
    ? `There ${toReview === 1 ? 'is 1 new show' : `are ${toReview} new shows`} on your podcast shortlist${agency ? ` from ${agency}` : ''}.`
    : podcastCount > 0
      ? `Your podcast shortlist${agency ? ` from ${agency}` : ''} is ready: ${podcastCount === 1 ? '1 show' : `${podcastCount} shows`} picked for you.`
      : `Your podcast shortlist${agency ? ` from ${agency}` : ''} is ready.`
  return [
    greeting,
    '',
    opening,
    '',
    'Open the link and tap Interested on the shows you like and Not a fit on the rest. No login needed, and you can change your mind any time.',
    '',
    url,
  ].join('\n')
}
