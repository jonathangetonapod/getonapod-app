import { SPRINT_CAL_URL } from '@/lib/sprintContent'

interface SprintCtaProps {
  line: string
}

/** The booking button again, between sections, so it is never far away. */
export const SprintCta = ({ line }: SprintCtaProps) => (
  <aside className="cta-band" aria-label="Book a call">
    <div className="wrap cta-band-in">
      <p>{line}</p>
      <a className="button" href={SPRINT_CAL_URL}>Book a 30-minute fit call</a>
    </div>
  </aside>
)
