import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'

import { createAdminClient, secretsMatch, writeAudit } from '../_shared/workspaceAuth.ts'
import { checkDomain, DOMAIN_CHECK_COLUMNS } from '../_shared/domainCheck.ts'

/**
 * Looks at custom domains nobody is looking at.
 *
 * Every check the platform performed was a side effect of a platform admin
 * having the domains card open: the poll only ran while that page was
 * mounted, and only for domains still setting up. A domain that reached
 * serving was never checked again by anything. Certificates renew on their
 * own until the day they do not, and the first anyone would have known was an
 * agency's client meeting a browser warning on the agency's own address.
 *
 * Invoked by pg_cron via pg_net with a shared secret — no user JWT
 * (verify_jwt = false), the same shape as inbox-enroll-tick.
 *
 * The check itself is the one the button runs. A second implementation here
 * would drift from it, and the drift would be invisible precisely because
 * nobody watches this path.
 */
const MAX_DOMAINS_PER_TICK = 25
// A domain still being set up is worth watching closely; one that has been
// serving for a month is worth watching, but not often. Both numbers are
// under the cron interval's control too — this is the floor, not the rate.
const SETUP_RECHECK_MS = 2 * 60 * 1000
const SERVING_RECHECK_MS = 6 * 60 * 60 * 1000
// An address nobody has finished setting up after a few days is most likely a
// typo or a change of mind. It is still looked at, in case the record turns
// up, but not every two minutes for ever.
const ABANDONED_AFTER_MS = 3 * 24 * 60 * 60 * 1000
const ABANDONED_RECHECK_MS = 30 * 60 * 1000
// Each check is a provider call and a DNS lookup, in sequence. Stop while
// there is still time to answer, and let the next run carry on.
const TICK_BUDGET_MS = 40 * 1000
const ROWS_PER_QUERY = 200

/**
 * How long to leave an address before looking again.
 *
 * A serving address is held over on one bad reading and only stops serving on
 * a second. At the serving pace that second reading was six hours away, so an
 * address whose record had moved to another workspace kept serving the old
 * one for most of a day. A doubt is settled at the setup pace instead.
 */
function recheckInterval(row: Record<string, unknown>, now: number): number {
  if (row.status === 'active') {
    return Number(row.consecutive_failures ?? 0) > 0 ? SETUP_RECHECK_MS : SERVING_RECHECK_MS
  }
  const created = typeof row.created_at === 'string' ? Date.parse(row.created_at) : Number.NaN
  const abandoned = row.status === 'awaiting_dns' && !Number.isNaN(created) && now - created > ABANDONED_AFTER_MS
  return abandoned ? ABANDONED_RECHECK_MS : SETUP_RECHECK_MS
}

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

serve(async (req) => {
  if (req.method !== 'POST') {
    return json(405, { error: 'method_not_allowed' })
  }
  const secret = Deno.env.get('DOMAIN_TICK_SECRET')?.trim()
  const presentedSecret = req.headers.get('x-domain-tick-secret') ?? ''
  if (!secret || !presentedSecret || !(await secretsMatch(presentedSecret, secret))) {
    return json(401, { error: 'unauthorized' })
  }

  const admin = createAdminClient()
  const now = Date.now()

  // Disabled rows are excluded: they are kept for history and deliberately
  // never resolved, so checking them would be spending a provider call to
  // learn something nobody acts on.
  //
  // Two reads, not one. Serving addresses are checked rarely and addresses
  // being set up often, and in a single list ordered by last check, enough
  // serving ones that are not yet due fill the page and the ones somebody is
  // waiting on never reach it.
  const columns = `${DOMAIN_CHECK_COLUMNS},last_checked_at,created_at`
  const [setup, serving] = await Promise.all([
    admin
      .from('workspace_domains')
      .select(columns)
      .in('status', ['awaiting_dns', 'provisioning', 'failed'])
      .order('last_checked_at', { ascending: true, nullsFirst: true })
      .limit(ROWS_PER_QUERY),
    admin
      .from('workspace_domains')
      .select(columns)
      .eq('status', 'active')
      .order('last_checked_at', { ascending: true, nullsFirst: true })
      .limit(ROWS_PER_QUERY),
  ])
  if (setup.error || serving.error) {
    return json(200, { checked: 0, error: 'domains_unavailable' })
  }

  const lastCheckedOf = (row: Record<string, unknown>) => (
    typeof row.last_checked_at === 'string' ? Date.parse(row.last_checked_at) : Number.NaN
  )
  const due = [...(setup.data ?? []), ...(serving.data ?? [])]
    .filter((row: Record<string, unknown>) => {
      const lastChecked = lastCheckedOf(row)
      // Never checked is always due — a row that failed to record a check is
      // the one most likely to be wrong.
      if (Number.isNaN(lastChecked)) return true
      return now - lastChecked >= recheckInterval(row, now)
    })
    .sort((left, right) => (lastCheckedOf(left) || 0) - (lastCheckedOf(right) || 0))
    .slice(0, MAX_DOMAINS_PER_TICK)

  let checked = 0
  let changed = 0
  // Carried back rather than swallowed. A sweep that reports "failed: 1" and
  // nothing else is the same unactionable answer this whole integration was
  // built to stop accepting from a provider — and nobody is watching a cron
  // job closely enough to go and reconstruct it.
  const errors: Array<{ hostname: string; message: string }> = []
  for (const row of due) {
    if (Date.now() - now > TICK_BUDGET_MS) break
    const before = row.status
    try {
      // Sequential on purpose. These are provider API calls, and the reason
      // this whole integration exists is that one of them rate-limited us at
      // the exact moment a domain was being added.
      const result = await checkDomain(admin, row as never, null, writeAudit)
      checked += 1
      if (result.status !== before) changed += 1
    } catch (error) {
      // One unreachable provider must not stop the rest of the sweep, and the
      // row keeps its previous status rather than being marked on a failure
      // that belongs to the network.
      errors.push({
        hostname: String(row.hostname ?? 'unknown'),
        message: error instanceof Error ? error.message.slice(0, 300) : 'unknown error',
      })
      // The attempt is still recorded. A row that always throws would
      // otherwise stay the oldest for ever, be first in every run, and with
      // enough of them nothing else would be checked again.
      await admin
        .from('workspace_domains')
        .update({ last_checked_at: new Date().toISOString() })
        .eq('id', row.id)
        .then(() => undefined, () => undefined)
    }
  }

  return json(200, { checked, changed, failed: errors.length, due: due.length, errors: errors.slice(0, 10) })
})
