import type { SettingsChange } from '@/components/workspace/settings/useSettingsDraft'

const ChangeValue = ({ change, value }: { change: SettingsChange; value: string | null }) => {
  if (!value) return <span className="text-muted-foreground">{change.emptyLabel}</span>
  if (change.kind === 'logo') {
    return (
      <span className="flex h-12 w-16 items-center justify-center rounded-md border bg-background p-1">
        <img src={value} alt="" className="max-h-full max-w-full object-contain" />
      </span>
    )
  }
  if (change.kind === 'color') {
    return (
      <span className="inline-flex items-center gap-2 font-mono">
        <span className="h-3.5 w-3.5 shrink-0 rounded ring-1 ring-black/10" style={{ backgroundColor: value }} aria-hidden="true" />
        {value}
      </span>
    )
  }
  return <span className="break-words">{value}</span>
}

/** Each change as the value before and the value after, side by side. */
export const SettingsChangeList = ({ changes }: { changes: SettingsChange[] }) => (
  <ul className="divide-y divide-border">
    {changes.map((change) => (
      <li key={change.key} className="py-3 first:pt-0 last:pb-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">{change.label}</h3>
          <span className="text-xs text-muted-foreground">
            {change.audience}
          </span>
        </div>
        <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
          <div className="min-w-0 rounded-lg bg-muted/60 p-2.5">
            <dt className="text-xs text-muted-foreground">Before</dt>
            <dd className="mt-1"><ChangeValue change={change} value={change.before} /></dd>
          </div>
          <div className="min-w-0 rounded-lg bg-primary/10 p-2.5">
            <dt className="text-xs text-muted-foreground">After</dt>
            <dd className="mt-1"><ChangeValue change={change} value={change.after} /></dd>
          </div>
        </dl>
      </li>
    ))}
  </ul>
)
