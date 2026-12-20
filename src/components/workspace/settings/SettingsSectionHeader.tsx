import type { ReactNode } from 'react'

interface SettingsSectionHeaderProps {
  title: string
  description: string
  /** Buttons that act on the whole section. */
  actions?: ReactNode
}

/** The heading every settings section opens with. */
export const SettingsSectionHeader = ({ title, description, actions }: SettingsSectionHeaderProps) => (
  <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
    <div className="min-w-0">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">{description}</p>
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </header>
)
