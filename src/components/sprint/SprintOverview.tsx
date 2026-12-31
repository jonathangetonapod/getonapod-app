import { useRef, useState, type KeyboardEvent } from 'react'
import { ArrowDown, ArrowRight, Check } from 'lucide-react'

import { SPRINT_PROFILES, type SprintAudience } from '@/lib/sprintContent'
import type { SprintGuestSelection } from './SprintPipeline'

const RESPONSIBILITIES = [
  { label: 'We handle', title: 'The setup and the guest booking.', items: ['Show strategy, name, cover and guest-facing page', '150+ target accounts for your approval', 'Guest invitations, replies, scheduling and reschedules', 'Host coaching, guest briefs and follow-up templates'] },
  { label: 'You handle', title: 'The conversations and the sales follow-up.', items: ['Approve your target list and invitation copy', 'Keep six recording slots open each week', 'Host five interviews of roughly 45 minutes each', 'Follow up on relevant needs and qualify sales opportunities'] },
  { label: 'Not included', title: 'Know the scope before you book.', items: ['Episode editing and publishing', 'Clips and social posting', 'Sales closing or ongoing CRM management', 'Guaranteed buying intent, customers or revenue'] },
]
const EXAMPLES: { label: string; audience: SprintAudience; index: number }[] = [
  { label: 'CTOs & technical leaders', audience: 'sell', index: 0 },
  { label: 'Operations & data leaders', audience: 'buy', index: 1 },
  { label: 'Agency & consulting founders', audience: 'referral', index: 0 },
]

export const SprintOverview = ({ selection, onSelect }: {
  selection: SprintGuestSelection
  onSelect: (audience: SprintAudience, index: number) => void
}) => {
  const [scope, setScope] = useState(0)
  const tabs = useRef<(HTMLButtonElement | null)[]>([])
  const guest = SPRINT_PROFILES[selection.audience][selection.index]
  const onKey = (event: KeyboardEvent, index: number) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? 2 : (index + (event.key === 'ArrowRight' ? 1 : -1) + 3) % 3
    setScope(next)
    tabs.current[next]?.focus()
  }
  return (
    <section className="section sprint-overview" id="opportunity" aria-labelledby="overview-heading">
      <div className="container">
        <div className="eyebrow orange">The offer, at a glance</div>
        <h2 className="display section-title" id="overview-heading">Your target accounts.<br /><em>Your next conversations.</em></h2>
        <p className="section-intro">We set up your podcast and invite the people you want to reach. You host the interviews and explore a business fit when there’s a reason to continue.</p>
        <dl className="overview-facts">
          <div><dt>The deliverable</dt><dd>5 interviews</dd><p>Recorded with guests who match the profile you approve.</p></div>
          <div><dt>Money-back guarantee</dt><dd>5 within 1 year</dd><p>Five approved guests booked within one year of launch or your money back. We aim to complete recordings in 45 days. <a href="#pricing">Guarantee terms ↗</a></p></div>
          <div><dt>One-time investment</dt><dd>$10,000</dd><p>$5,000 at signing. $5,000 when ready to launch.</p></div>
        </dl>
        <div className="overview-interactive">
          <div className="overview-scope">
            <div className="smallcaps">01 / Who does what?</div>
            <div className="overview-tabs" role="tablist" aria-label="Sprint responsibilities">
              {RESPONSIBILITIES.map((item, index) => <button key={item.label} type="button" role="tab" id={`scope-tab-${index}`} aria-controls="scope-panel" aria-selected={scope === index} tabIndex={scope === index ? 0 : -1} ref={(element) => { tabs.current[index] = element }} onKeyDown={(event) => onKey(event, index)} onClick={() => setScope(index)}>{item.label}</button>)}
            </div>
            <div id="scope-panel" role="tabpanel" aria-labelledby={`scope-tab-${scope}`} tabIndex={0}>
              <h3>{RESPONSIBILITIES[scope].title}</h3>
              <ul>{RESPONSIBILITIES[scope].items.map((item) => <li key={item}><Check size={17} aria-hidden="true" /><span>{item}</span></li>)}</ul>
            </div>
          </div>
          <div className="overview-example">
            <div className="smallcaps">02 / Try it with a guest profile</div>
            <h3>Who do you want to reach?</h3>
            <div className="overview-choices" role="group" aria-label="Choose an example guest">
              {EXAMPLES.map((item) => <button type="button" key={item.label} aria-pressed={selection.audience === item.audience && selection.index === item.index} onClick={() => onSelect(item.audience, item.index)}>{item.label}<ArrowRight size={16} aria-hidden="true" /></button>)}
            </div>
            <div className="overview-preview" aria-live="polite"><span>Example interview with a {guest.role}</span><p>“{guest.question}”</p></div>
            <a className="text-link" href="#invitation">Preview this invitation <ArrowDown size={16} aria-hidden="true" /></a>
            <p className="overview-disclosure">Fictional examples. Your real guest list is approved before outreach.</p>
          </div>
        </div>
      </div>
    </section>
  )
}
