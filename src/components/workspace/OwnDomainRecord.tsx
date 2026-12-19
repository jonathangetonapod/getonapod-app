import type { ReactNode } from 'react'
import { Copy } from 'lucide-react'
import { subdomainLabel } from '@/lib/customDomain'

interface OwnDomainRecordProps {
  hostname: string
  type: string
  value: string
  /** The amber take-back notice draws its labels to match. */
  tone?: 'plain' | 'amber'
  onCopy: (value: string) => void
}

/**
 * The one DNS record, as three fields an owner copies into their DNS host.
 *
 * Name is the subdomain alone, because that is what most hosts want and the
 * full address typed there becomes podcasts.agency.com.agency.com. The value
 * wraps instead of being cut off: it is long, and a clipped one cannot be
 * read out to whoever is doing the typing.
 */
export const OwnDomainRecord = ({ hostname, type, value, tone = 'plain', onCopy }: OwnDomainRecordProps) => {
  const term = tone === 'amber' ? 'text-amber-900/80' : 'text-muted-foreground'
  const copyButton = (text: string, what: string): ReactNode => (
    <button
      type="button"
      className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded ${term} hover:bg-black/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
      onClick={() => onCopy(text)}
      aria-label={`Copy the DNS ${what} for ${hostname}`}
    >
      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  )
  const label = subdomainLabel(hostname)

  return (
    <dl className="grid gap-2 text-xs sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,2fr)] sm:gap-x-6">
      <div><dt className={term}>Type</dt><dd className="mt-0.5 font-mono">{type}</dd></div>
      <div className="min-w-0">
        <dt className={term}>Name</dt>
        <dd className="mt-0.5 flex items-start gap-1"><span className="break-all font-mono">{label}</span>{copyButton(label, 'name')}</dd>
      </div>
      <div className="min-w-0">
        <dt className={term}>Value</dt>
        <dd className="mt-0.5 flex items-start gap-1"><span className="select-all break-all font-mono">{value}</span>{copyButton(value, 'value')}</dd>
      </div>
    </dl>
  )
}
