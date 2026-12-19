/**
 * Does a hostname already point at this platform?
 *
 * Every agency's DNS record points at the same target, so the record proves
 * that somebody who controls the domain once chose this platform. It does not
 * prove which workspace they chose it for. A record left in place after an
 * address was removed would let the next workspace to claim that hostname go
 * live on it: the provider sees a correct record and issues the certificate.
 * So a hostname that resolves here *before* it has been added is not a fresh
 * setup, and is not handed to whoever asks first.
 *
 * Asked over HTTPS rather than Deno.resolveDns, which the hosted runtime does
 * not offer.
 */

const RESOLVER = 'https://cloudflare-dns.com/dns-query'
const TIMEOUT_MS = 5000
const TYPE_A = 1
const TYPE_CNAME = 5
const TYPE_AAAA = 28

interface DnsAnswer {
  type: number
  data: string
}

export interface DnsReading {
  /** Every name the hostname is an alias for, in lower case, no trailing dot. */
  aliases: string[]
  /** Every address it ends at. */
  addresses: string[]
}

const clean = (value: string) => value.trim().toLowerCase().replace(/\.$/u, '')

/** Reads one resolver answer. Anything unrecognised reads as no records. */
export function readDnsAnswers(payload: unknown): DnsReading {
  const answers = (payload as { Answer?: unknown } | null)?.Answer
  const rows = (Array.isArray(answers) ? answers : []).filter(
    (row): row is DnsAnswer => typeof row?.type === 'number' && typeof row?.data === 'string',
  )
  return {
    aliases: rows.filter((row) => row.type === TYPE_CNAME).map((row) => clean(row.data)),
    addresses: rows.filter((row) => row.type === TYPE_A || row.type === TYPE_AAAA).map((row) => clean(row.data)),
  }
}

/**
 * True when the hostname's records lead to the target: it is an alias for it,
 * or (where the alias is hidden behind a proxy) it ends at one of the same
 * addresses.
 */
export function pointsAt(hostname: DnsReading, target: string, targetReading: DnsReading): boolean {
  const wanted = clean(target)
  if (hostname.aliases.includes(wanted)) return true
  return hostname.addresses.some((address) => targetReading.addresses.includes(address))
}

async function lookup(name: string, type: 'A' | 'AAAA', fetcher: typeof fetch): Promise<DnsReading> {
  const url = `${RESOLVER}?name=${encodeURIComponent(name)}&type=${type}`
  const response = await fetcher(url, {
    headers: { accept: 'application/dns-json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!response.ok) throw new Error(`resolver answered ${response.status}`)
  const payload = await response.json()
  // 0 is an answer, 3 is "no such name". Anything else is the resolver
  // failing, which is not the same as the name being free.
  const status = (payload as { Status?: unknown } | null)?.Status
  if (status !== 0 && status !== 3) throw new Error(`resolver status ${String(status)}`)
  return readDnsAnswers(payload)
}

/** Every record a name has. Throws when the resolver cannot be asked. */
export async function readHostname(name: string, fetcher: typeof fetch = fetch): Promise<DnsReading> {
  const [a, aaaa] = await Promise.all([lookup(name, 'A', fetcher), lookup(name, 'AAAA', fetcher)])
  return { aliases: [...a.aliases, ...aaaa.aliases], addresses: [...a.addresses, ...aaaa.addresses] }
}

/**
 * Throws when the resolver cannot be asked. The caller decides what an
 * unanswered question means; here it must not mean "free".
 */
export async function hostnamePointsAt(
  hostname: string,
  target: string,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  const [own, targetReading] = await Promise.all([readHostname(hostname, fetcher), readHostname(target, fetcher)])
  return pointsAt(own, target, { aliases: [], addresses: targetReading.addresses })
}

/**
 * A DNS target of a workspace's own.
 *
 * The shared target cannot say which workspace a record was made for, so
 * nothing built on it can settle whose a hostname is: whoever claims it first
 * holds it, and a record left behind serves the next claimant. A target that
 * carries the workspace settles it. Only somebody who controls the domain can
 * point it at `w<workspace>.<base>`, and doing so names the one workspace they
 * mean. The label does not need to be secret, only different per workspace:
 * knowing another agency's label is no use without their DNS.
 *
 * `<base>` is a wildcard record on the platform's zone that leads to the same
 * place the shared target does, so the provider treats both alike.
 */
const WORKSPACE_TARGET = /^w[0-9a-f]{20}\.[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/u

export async function workspaceTargetLabel(workspaceId: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`workspace-domain:${workspaceId}`))
  const hex = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return `w${hex.slice(0, 20)}`
}

/** The configured base, or null when workspaces do not get their own target. */
export function workspaceTargetBase(value = Deno.env.get('CLOUDFLARE_SAAS_CNAME_BASE')): string | null {
  const base = clean(value ?? '').replace(/^\*\./u, '')
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/u.test(base) ? base : null
}

export async function workspaceTarget(workspaceId: string, base = workspaceTargetBase()): Promise<string | null> {
  return base ? `${await workspaceTargetLabel(workspaceId)}.${base}` : null
}

export type WorkspaceProof = 'not_required' | 'proven' | 'missing' | 'unknown'

export interface ProvableDomain {
  workspace_id: string
  hostname: string
  dns_record_value: string | null
}

/**
 * Whether the hostname's record names the workspace that holds the row.
 *
 * Decided from the row, not from configuration: a row that was handed a
 * workspace target must keep proving it even if the setting is later removed.
 *
 * A row handed the shared target (every address an operator attached, and any
 * added before workspaces had targets) cannot prove anything with it, and is
 * not asked to. It can still be contradicted. A record that names a different
 * workspace is the domain's holder saying, in the one place only they can
 * write, that the hostname is somebody else's. Without this, such a row would
 * go live on the very record its rightful holder created to take it back.
 *
 *   missing   the resolver answered, and the record is absent or names another
 *   unknown   the resolver could not be asked, which says nothing either way
 */
export async function workspaceProof(domain: ProvableDomain, fetcher: typeof fetch = fetch): Promise<WorkspaceProof> {
  const value = clean(domain.dns_record_value ?? '')
  const ownLabel = `${await workspaceTargetLabel(domain.workspace_id)}.`
  const shared = !WORKSPACE_TARGET.test(value)
  // A target carrying some other workspace's label proves nothing for this one.
  if (!shared && !value.startsWith(ownLabel)) return 'missing'
  try {
    const { aliases } = await readHostname(domain.hostname, fetcher)
    if (!shared) return aliases.includes(value) ? 'proven' : 'missing'
    const namesAnother = aliases.some((alias) => WORKSPACE_TARGET.test(alias) && !alias.startsWith(ownLabel))
    return namesAnother ? 'missing' : 'not_required'
  } catch {
    return 'unknown'
  }
}

/**
 * What a provider's reading is worth once the proof is taken into account.
 * The provider only knows the record reaches the platform; it would call a
 * record made for another workspace, or left by one, just as good.
 */
export function applyWorkspaceProof(
  reading: { status: string; error: string | null },
  proof: WorkspaceProof,
  domain: { hostname: string; status: string; dns_record_value: string | null },
): { status: string; error: string | null } {
  if (proof === 'not_required' || proof === 'proven') return reading
  // Nothing to withhold: the provider is not saying the record is in place.
  if (reading.status !== 'active' && reading.status !== 'provisioning') return reading
  if (proof === 'unknown') {
    // A resolver that could not be reached is not the address's fault, and
    // must not take a serving one down. One not yet live waits a little more.
    if (domain.status === 'active') return reading
    return {
      status: 'provisioning',
      error: 'The DNS record could not be confirmed just now. It is checked again every minute',
    }
  }
  return {
    status: 'awaiting_dns',
    error: WORKSPACE_TARGET.test(clean(domain.dns_record_value ?? ''))
      ? `The DNS record for ${domain.hostname} does not point at ${domain.dns_record_value}. Set its value to that`
      // On the shared target, missing means the record names somebody else.
      : `The DNS record for ${domain.hostname} points at a different workspace`,
  }
}
