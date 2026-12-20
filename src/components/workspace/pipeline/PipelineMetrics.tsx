import { CalendarDays, CircleAlert, MessagesSquare, Radio, UsersRound } from 'lucide-react'
import { PIPELINE_KPI_LABELS, type PipelineKpi } from './pipelineRollup'

const METRICS: Array<{ kpi: PipelineKpi; Icon: typeof UsersRound; tint: string }> = [
  { kpi: 'active', Icon: UsersRound, tint: 'ppl-iris' },
  { kpi: 'attention', Icon: CircleAlert, tint: 'ppl-gold' },
  { kpi: 'conversations', Icon: MessagesSquare, tint: 'ppl-blue' },
  { kpi: 'recordings', Icon: CalendarDays, tint: 'ppl-teal' },
  { kpi: 'published', Icon: Radio, tint: 'ppl-pink' },
]

/** The five portfolio stats. Each one opens the records it counts. */
export const PipelineMetrics = ({
  counts,
  onOpen,
}: {
  /** Null while the pipeline is loading. */
  counts: Record<PipelineKpi, number> | null
  onOpen: (kpi: PipelineKpi) => void
}) => (
  <section className="ppl-metrics" aria-label="Pipeline summary" aria-busy={counts === null}>
    {METRICS.map(({ kpi, Icon, tint }) => (
      <button
        key={kpi}
        type="button"
        className="ppl-btn ppl-stat"
        disabled={counts === null}
        onClick={() => onOpen(kpi)}
        aria-label={counts ? `${PIPELINE_KPI_LABELS[kpi]}: ${counts[kpi].toLocaleString()}` : PIPELINE_KPI_LABELS[kpi]}
      >
        <span className={`ppl-sym ${tint}`}><Icon aria-hidden="true" size={20} /></span>
        <span className="ppl-num">
          {counts
            ? <b>{counts[kpi].toLocaleString()}</b>
            : <b><span className="ppl-skeleton" style={{ display: 'block', width: 34, height: 26 }} /></b>}
          <small>{PIPELINE_KPI_LABELS[kpi]}</small>
        </span>
      </button>
    ))}
  </section>
)
