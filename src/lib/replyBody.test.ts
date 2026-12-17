import { describe, expect, it } from 'vitest'
import { splitReplyBody } from '@/lib/replyBody'

describe('splitReplyBody', () => {
  it('keeps a reply with no quoted history whole', () => {
    expect(splitReplyBody('Thursday works.\n\nThanks,\nNina')).toEqual({ latest: 'Thursday works.\n\nThanks,\nNina', earlier: '' })
  })

  it('folds a Gmail-style quote and strips its markers', () => {
    const body = 'Send me the bio.\n\nOn Mon, Dec 15, 2026 at 9:00 AM Sam <sam@agency.com> wrote:\n> Would Jordan fit your show?\n> Thanks'
    expect(splitReplyBody(body)).toEqual({
      latest: 'Send me the bio.',
      earlier: 'On Mon, Dec 15, 2026 at 9:00 AM Sam <sam@agency.com> wrote:\nWould Jordan fit your show?\nThanks',
    })
  })

  it('handles a quote header wrapped across two lines', () => {
    const body = 'Yes please.\nOn Mon, Dec 15, 2026 at 9:00 AM Sam\n<sam@agency.com> wrote:\nEarlier pitch'
    expect(splitReplyBody(body).latest).toBe('Yes please.')
    expect(splitReplyBody(body).earlier).toContain('Earlier pitch')
  })

  it('folds an Outlook header block', () => {
    const body = 'We will pass this time.\r\n\r\nFrom: Sam <sam@agency.com>\r\nSent: Monday\r\nSubject: Guest idea\r\n\r\nPitch text'
    expect(splitReplyBody(body)).toEqual({
      latest: 'We will pass this time.',
      earlier: 'From: Sam <sam@agency.com>\nSent: Monday\nSubject: Guest idea\n\nPitch text',
    })
  })

  it('does not treat a sentence starting with "From:" alone as a quote', () => {
    expect(splitReplyBody('From: our producer, a yes.').earlier).toBe('')
  })

  it('shows a body that is entirely quoted as the message and tolerates nothing', () => {
    expect(splitReplyBody('> only a quote')).toEqual({ latest: '> only a quote', earlier: '' })
    expect(splitReplyBody(null)).toEqual({ latest: '', earlier: '' })
  })
})
