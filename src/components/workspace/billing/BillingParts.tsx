import { KeyRound, Route, Sparkles, type LucideIcon } from 'lucide-react'
import type { BillingTone } from '@/lib/billingView'
import type { WorkspaceAiProvider } from '@/services/workspaceStaff'

interface StatePillProps { label: string; tone?: BillingTone }

/** A status as words with a dot; the colour only repeats what the words say. */
export const StatePill = ({ label, tone = 'ok' }: StatePillProps) => (
  <span className="bill-state" data-tone={tone}>{label}</span>
)

interface TileProps { icon: LucideIcon; kind?: string; size?: number }

export const Tile = ({ icon: Icon, kind, size = 21 }: TileProps) => (
  <span className="bill-tile" data-kind={kind} aria-hidden="true"><Icon width={size} height={size} strokeWidth={1.75} /></span>
)

const CLAUDE_RAYS = [11, 10.7, 12, 11.5, 9, 11, 10.3, 12, 10, 10.5, 11, 12, 10.7, 10, 12, 10.8, 10.1, 11]

/** The provider's mark on its tinted tile; a key when none is chosen yet. */
export const ProviderTile = ({ provider }: { provider: WorkspaceAiProvider | null }) => {
  if (provider === 'anthropic') {
    return (
      <span className="bill-tile" data-kind="anthropic" aria-hidden="true">
        <svg viewBox="-13 -13 26 26" width="27" height="27" fill="currentColor">
          {CLAUDE_RAYS.map((length, index) => (
            <path key={index} transform={`rotate(${index * 20 - 4})`} d={`M-1.35 0 L-.8 -${length} L.9 -${length - 0.2} L1.15 0Z`} />
          ))}
        </svg>
      </span>
    )
  }
  if (provider === 'openai') return <Tile icon={Sparkles} kind="openai" />
  if (provider === 'openrouter') return <Tile icon={Route} kind="openrouter" />
  return <Tile icon={KeyRound} />
}

interface NoteProps { icon: LucideIcon; tone?: 'warning'; children: React.ReactNode }

export const Note = ({ icon: Icon, tone, children }: NoteProps) => (
  <div className={`bill-block bill-note${tone ? ' bill-warning' : ''}`}>
    <Icon width={17} height={17} strokeWidth={1.75} aria-hidden="true" />
    <div>{children}</div>
  </div>
)

// Two offset strands give the plan card its audio-wave motif.
const WAVE_PATHS = (() => {
  const paths: Array<{ d: string; opacity: string }> = []
  for (let j = 0; j <= 38; j++) {
    const t = j / 38
    const u = 1 - t
    paths.push({
      d: `M-20 ${194 + t * 52} C74 ${192 + t * 38} 97 ${74 + t * 128} 169 ${141 + t * 27} S271 ${201 - t * 172} 312 ${109 - t * 70} S388 ${6 + t * 132} 434 ${36 + t * 126}`,
      opacity: (0.29 + 0.38 * u * u).toFixed(2),
    })
  }
  for (let j = 0; j < 23; j++) {
    const t = j / 22
    paths.push({
      d: `M35 ${252 - 14 * t} C178 211 150 ${61 + t * 46} 252 ${124 + t * 59} S355 ${212 - t * 94} 440 ${101 - t * 108}`,
      opacity: '.24',
    })
  }
  return paths
})()

/** Decoration only: hidden from assistive technology. */
export const PlanWaveform = () => (
  <svg className="bill-plan-art" viewBox="0 0 400 235" preserveAspectRatio="none" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="bill-wave-ink">
        <stop stopColor="#dac9ff" stopOpacity="0" />
        <stop offset=".34" stopColor="#d2beff" stopOpacity=".31" />
        <stop offset=".76" stopColor="#f2edff" stopOpacity=".92" />
        <stop offset="1" stopColor="#ddd3ff" />
      </linearGradient>
    </defs>
    <g stroke="url(#bill-wave-ink)" strokeWidth="1.1">
      {WAVE_PATHS.map((path, index) => <path key={index} d={path.d} opacity={path.opacity} />)}
    </g>
  </svg>
)
