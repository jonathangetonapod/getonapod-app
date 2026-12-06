export interface ApprovalShareMessageInput {
  url: string
  clientName: string
  contactPerson?: string | null
  agencyName?: string | null
  podcastCount: number
  reviewedCount: number
}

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
}: ApprovalShareMessageInput) => {
  const agency = agencyName?.trim()
  const toReview = Math.max(0, podcastCount - reviewedCount)
  const opening = reviewedCount > 0 && toReview > 0
    ? `There ${toReview === 1 ? 'is 1 new show' : `are ${toReview} new shows`} on your podcast shortlist${agency ? ` from ${agency}` : ''}.`
    : podcastCount > 0
      ? `Your podcast shortlist${agency ? ` from ${agency}` : ''} is ready: ${podcastCount === 1 ? '1 show' : `${podcastCount} shows`} picked for you.`
      : `Your podcast shortlist${agency ? ` from ${agency}` : ''} is ready.`
  return [
    `Hi ${firstNameOf(contactPerson, clientName)},`,
    '',
    opening,
    '',
    'Open the link and tap Interested on the shows you like and Not a fit on the rest. No login needed, and you can change your mind any time.',
    '',
    url,
  ].join('\n')
}

