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

/**
 * Throws when the resolver cannot be asked. The caller decides what an
 * unanswered question means; here it must not mean "free".
 */
export async function hostnamePointsAt(
  hostname: string,
  target: string,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  const [a, aaaa, targetA, targetAaaa] = await Promise.all([
    lookup(hostname, 'A', fetcher),
    lookup(hostname, 'AAAA', fetcher),
    lookup(target, 'A', fetcher),
    lookup(target, 'AAAA', fetcher),
  ])
  return pointsAt(
    { aliases: [...a.aliases, ...aaaa.aliases], addresses: [...a.addresses, ...aaaa.addresses] },
    target,
    { aliases: [], addresses: [...targetA.addresses, ...targetAaaa.addresses] },
  )
}
