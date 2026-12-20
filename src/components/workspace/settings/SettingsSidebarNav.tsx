import { ArrowLeft, Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'
import type { SettingsSectionGroup, SettingsSectionId } from '@/components/workspace/settings/settingsSections'

export interface SettingsNavBadge {
  count: number
  /** What the number counts, for a screen reader and the tooltip. */
  label: string
}

interface SettingsSidebarNavProps {
  groups: SettingsSectionGroup[]
  activeId: SettingsSectionId | null
  hrefFor: (id: SettingsSectionId) => string
  /** The page to return to, and what to call it. */
  backHref: string
  backLabel: string
  badges?: Partial<Record<SettingsSectionId, SettingsNavBadge>>
  /** Sections holding edits that have not been saved. */
  unsaved?: SettingsSectionId[]
  onSearch: () => void
  /** Closes the drawer this menu sits in on a small screen. */
  onNavigate: () => void
}

/**
 * The settings menu, which takes the place of the app's page list while
 * Settings is open. Each entry is a link, so the section is in the address
 * and the back button returns to the one before.
 */
export const SettingsSidebarNav = ({
  groups, activeId, hrefFor, backHref, backLabel, badges = {}, unsaved = [], onSearch, onNavigate,
}: SettingsSidebarNavProps) => (
  <div className="flex min-h-full flex-col">
    <Link
      to={backHref}
      onClick={onNavigate}
      className="flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="truncate">{backLabel}</span>
    </Link>

    <button
      type="button"
      onClick={() => { onNavigate(); onSearch() }}
      className="mt-3 flex min-h-10 w-full items-center gap-2 rounded-lg border border-border bg-background px-3 text-left text-sm text-muted-foreground shadow-sm transition-colors hover:border-primary/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="flex-1">Search settings</span>
      <kbd className="rounded border border-border bg-muted px-1.5 text-xs font-medium" aria-hidden="true">/</kbd>
    </button>

    <nav aria-label="Settings sections" className="mt-2 flex-1">
      {groups.map((group) => {
        const headingId = `settings-nav-${group.label.toLowerCase().replace(/\s+/gu, '-')}`
        return (
          <div key={group.label} className="mt-5">
            <p id={headingId} className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{group.label}</p>
            <ul aria-labelledby={headingId} className="space-y-0.5">
              {group.sections.map((section) => {
                const Icon = section.icon
                const active = section.id === activeId
                const badge = badges[section.id]
                const hasUnsaved = unsaved.includes(section.id)
                return (
                  <li key={section.id}>
                    <Link
                      to={hrefFor(section.id)}
                      onClick={onNavigate}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        active ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                      )}
                    >
                      <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{section.label}</span>
                      {hasUnsaved && (
                        <span className="h-2 w-2 shrink-0 rounded-full bg-primary" title="Unsaved changes">
                          <span className="sr-only">, unsaved changes</span>
                        </span>
                      )}
                      {badge && badge.count > 0 && (
                        <span
                          className="min-w-6 shrink-0 rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-center text-xs font-semibold text-amber-900"
                          title={badge.label}
                        >
                          <span aria-hidden="true">{badge.count > 99 ? '99+' : badge.count}</span>
                          <span className="sr-only">, {badge.label}</span>
                        </span>
                      )}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}
    </nav>
  </div>
)
