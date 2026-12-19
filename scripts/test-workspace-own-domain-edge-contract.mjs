import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const fn = readFileSync('supabase/functions/workspace-own-domain/index.ts', 'utf8')
const dns = readFileSync('supabase/functions/_shared/domainDns.ts', 'utf8')
const check = readFileSync('supabase/functions/_shared/domainCheck.ts', 'utf8')
const operator = readFileSync('supabase/functions/workspace-domains/index.ts', 'utf8')
const config = readFileSync('supabase/config.toml', 'utf8')
const service = readFileSync('src/services/workspaceOwnDomain.ts', 'utf8')
const card = readFileSync('src/components/workspace/WorkspaceOwnDomainCard.tsx', 'utf8')
const row = readFileSync('src/components/workspace/OwnDomainRow.tsx', 'utf8')
const settings = readFileSync('src/pages/app/WorkspaceStaff.tsx', 'utf8')
const checklist = readFileSync('src/components/workspace/SetupChecklist.tsx', 'utf8')

const block = (source, from, to) => {
  const start = source.indexOf(from)
  assert.ok(start >= 0, `missing block start: ${from}`)
  const end = to ? source.indexOf(to, start + from.length) : source.length
  assert.ok(end > start, `missing block end: ${to}`)
  return source.slice(start, end)
}

// A signed-in member of the workspace named in the request. The operator's
// function keeps its own, wider door and is not reached from here.
assert.match(config, /\[functions\.workspace-own-domain\]\s+verify_jwt = true/u)
assert.match(fn, /requireAuthenticatedUser\(req\)/u)
assert.match(fn, /requireWorkspaceFeatureAccess\(context, workspaceId, \{/u)
assert.doesNotMatch(fn, /requirePlatformAdmin/u, 'this is the owner surface; workspace-domains is the operator one')
assert.doesNotMatch(fn, /allowAgentToken/u, 'a connected AI app must not be able to attach a hostname')
assert.match(operator, /requirePlatformAdmin\(req\)/u, 'the operator function stays operator-only')
assert.doesNotMatch(operator, /requireWorkspaceFeatureAccess/u)

// Seeing and removing an address outlives the subscription; attaching one does not.
assert.match(fn, /billingRecovery: action !== 'add',/u)
// Members never see workspace settings; owners change the address.
assert.match(fn, /if \(access\.role === 'member'\) \{\s+throw new HttpError\(403/u)
assert.match(fn, /return access\.role === 'owner' \|\| access\.role === 'platform_admin'/u)

const statusBlock = block(fn, "if (action === 'status')", "if (action === 'add')")
const addBlock = block(fn, "if (action === 'add')", "requireOnlyKeys(body, ['action', 'workspace_id', 'domain_id'])")
const checkBlock = block(fn, "if (action === 'check')", "if (action !== 'remove')")
const removeBlock = block(fn, "if (action !== 'remove')")

assert.ok(
  fn.indexOf('requireWorkspaceFeatureAccess(') < fn.indexOf("if (action === 'status')"),
  'access is settled before any action runs',
)
for (const [name, source] of [['add', addBlock], ['remove', removeBlock]]) {
  assert.match(source, /requireManager\(access\)/u, `${name} must be owner-only`)
}
assert.doesNotMatch(statusBlock, /requireManager/u, 'an admin can see where the address has got to')
assert.ok(
  addBlock.indexOf('requireManager(access)') < addBlock.indexOf('createProviderDomain('),
  'nothing is registered at the provider for someone who may not add',
)
assert.ok(
  removeBlock.indexOf('requireManager(access)') < removeBlock.indexOf('deleteProviderDomain('),
  'nothing is released at the provider for someone who may not remove',
)

// Tenancy: every row read by id also names the workspace, so a domain id from
// another workspace finds nothing. The only read without a workspace is the
// "is this hostname taken" check, which returns an id and nothing else.
const reads = [...fn.matchAll(/\.from\('workspace_domains'\)([\s\S]*?)(?=\n\s*if \(|\n\s*const \{|\n\s*return |\n\s*await )/gu)].map((match) => match[1])
assert.equal(reads.length, 10, 'every workspace_domains query is accounted for')
const unscoped = reads.filter((query) => !/\.eq\('workspace_id', workspaceId\)/u.test(query) && !/workspace_id: workspaceId/u.test(query))
// Two reach outside the caller's workspace, both by the exact hostname the
// caller typed: finding who holds it, and releasing a claim its DNS disowns.
assert.equal(unscoped.length, 2)
assert.match(unscoped[0], /\.select\('id,workspace_id,status,is_primary,provider,provider_domain_id'\)\s+\.eq\('hostname', hostname\)\s+\.maybeSingle\(\)/u)
assert.match(unscoped[1], /\.delete\(\)\s+\.eq\('id', existing\.id\)\s+\.eq\('hostname', hostname\)/u)
for (const source of [checkBlock, removeBlock]) {
  assert.match(source, /\.eq\('workspace_id', workspaceId\)\s+\.eq\('id', domainId\)/u)
}
assert.match(removeBlock, /\.delete\(\)\s+\.eq\('workspace_id', workspaceId\)\s+\.eq\('id', domainId\)/u)
// Turned off by an operator: removing it and adding it again would undo that.
assert.match(
  removeBlock,
  /if \(domain\.status === 'disabled' && access\.role !== 'platform_admin'\) \{\s+throw new HttpError\(409, 'DOMAIN_DISABLED'/u,
)
assert.ok(removeBlock.indexOf("'DOMAIN_DISABLED'") < removeBlock.indexOf('deleteProviderDomain('))
assert.match(row, /canManage && domain\.status !== 'disabled' && \(/u, 'no Remove button on a turned-off address')
// A hostname another agency holds is refused without naming the holder.
const takenBlock = block(addBlock, 'if (existing) {', '// Without targets of their own')
assert.match(takenBlock, /HOSTNAME_TAKEN/u)
// Nothing about the holder reaches a response or an error message.
for (const message of takenBlock.matchAll(/new HttpError\(\d+, '[A-Z_]+', '([^']+)'\)/gu)) {
  assert.doesNotMatch(message[1], /workspace|\$\{/u)
}
assert.doesNotMatch(addBlock.slice(addBlock.lastIndexOf('return jsonResponse(')), /existing/u)
assert.doesNotMatch(block(addBlock, 'return jsonResponse(', '}'), /existing|workspace_id/u)

// A claim is only a claim. The hostname goes to the workspace its DNS record
// names, and to nobody on any other ground.
assert.match(takenBlock, /if \(!ownTarget\) \{\s+throw new HttpError\(409, 'HOSTNAME_TAKEN'/u, 'no target of its own: nothing is released')
assert.match(
  takenBlock,
  /if \(existing\.status === 'disabled' \|\| existing\.workspace_id === workspaceId\) throw claimed\(\)/u,
  'an address an operator turned off is not released either',
)
// One answer for every claim that cannot be taken, so a refusal does not say
// whether the holder is turned off, the caller itself, or simply unproven.
assert.equal([...takenBlock.matchAll(/'HOSTNAME_TAKEN'/gu)].length, 2)
assert.equal([...takenBlock.matchAll(/throw claimed\(\)/gu)].length, 2)
assert.match(takenBlock, /readHostname\(hostname\)\.then\(\(reading\) => reading\.aliases\.includes\(ownTarget\)\)\.catch\(\(\) => null\)/u)
assert.match(takenBlock, /if \(named === null\) \{\s+throw new HttpError\(503, 'DOMAIN_UNVERIFIABLE'/u, 'not being able to ask is not proof')
assert.match(takenBlock, /if \(!named\) throw claimed\(\)/u)
assert.ok(
  takenBlock.indexOf("if (!named)") < takenBlock.indexOf('deleteProviderDomain(providerOfRow(existing.provider)'),
  'nothing is released before the record has been seen to name the caller',
)
assert.match(takenBlock, /action: 'workspace\.domain\.displaced',/u)
assert.match(takenBlock, /workspaceId: existing\.workspace_id,/u, 'written where the workspace that lost it will find it')
const displacedAudit = block(takenBlock, "action: 'workspace.domain.displaced'")
assert.doesNotMatch(displacedAudit, /workspaceId\b(?!: existing)/u, 'and silent about who took it')
// Taking an address from another workspace is written down before it is done,
// and not done if it cannot be. The entry does not carry the taker's user id.
assert.match(takenBlock, /await writeAuditOrRefuse\(admin, \{\s+workspaceId: existing\.workspace_id,\s+actorUserId: null as unknown as string,\s+action: 'workspace\.domain\.displaced',/u)
assert.ok(takenBlock.indexOf('writeAuditOrRefuse(') < takenBlock.indexOf('deleteProviderDomain(providerOfRow(existing.provider)'))
assert.match(takenBlock, /was_primary: existing\.is_primary === true/u)

// The target is the workspace's own, and the row carries it, which is what
// makes the shared check hold the address back until the record names it.
assert.match(fn, /return provider === 'cloudflare' \? workspaceTarget\(workspaceId\) : Promise\.resolve\(null\)/u)
assert.match(addBlock, /dns_record_value: ownTarget \?\? created\.dnsRecordValue,/u)
assert.match(statusBlock, /cname_target: await ownTargetFor\(providerForNewDomains\(\), workspaceId\),/u)
// A target with no wildcard record behind it is not handed out.
assert.match(addBlock, /readHostname\(ownTarget\)\.then\(\(reading\) => reading\.addresses\.length > 0\)\.catch\(\(\) => null\)/u)
assert.match(addBlock, /if \(reachable === null\) \{\s+throw new HttpError\(503, 'DOMAIN_UNVERIFIABLE'/u, 'a lookup that failed is not a record that is missing')
assert.match(addBlock, /if \(!reachable\) \{\s+throw new HttpError\(503, 'DOMAIN_SETUP_INCOMPLETE'/u)
assert.ok(addBlock.indexOf("'DOMAIN_SETUP_INCOMPLETE'") < addBlock.indexOf('createProviderDomain('))

assert.match(check, /applyWorkspaceProof\(\s+provider,\s+await workspaceProof\(/u, 'every check, by button or by schedule, asks for the proof')
assert.match(check, /first_activated_at,dns_record_value'/u, 'and reads the record the row was handed')
assert.match(dns, /const shared = !WORKSPACE_TARGET\.test\(value\)/u, 'decided from the row, so removing the setting cannot waive it')
assert.match(dns, /if \(!shared && !value\.startsWith\(ownLabel\)\) return 'missing'/u)
assert.match(dns, /if \(!shared\) return aliases\.includes\(value\) \? 'proven' : 'missing'/u, 'an alias, never a shared address: every workspace target ends at the same ones')
// A shared-target address is asked for no proof, but a record naming another
// workspace contradicts it: it must not go live on the record its rightful
// holder made to take it back.
assert.match(dns, /WORKSPACE_TARGET\.test\(alias\) && !alias\.startsWith\(ownLabel\) && \(!pinned \|\| alias\.endsWith\(`\.\$\{pinned\}`\)\)/u, 'only a target on the platform base contradicts')
assert.match(dns, /return namesAnother \? 'missing' : 'not_required'/u)
assert.match(dns, /if \(domain\.status === 'active'\) return reading/u, 'a resolver outage does not take a serving address down')

// Each attempt may register a provider hostname and release somebody's claim
// whether or not it ends in an address, so attempts are what is limited: taken
// before anything outside the database is asked, and counted after being
// written so a burst cannot all read the same total.
const allowance = block(fn, 'async function reserveAddAttempt(', 'function platformHost()')
const reserve = block(allowance, 'async function reserveAddAttempt(', 'async function addAttemptsToday(')
assert.match(reserve, /await writeAuditOrRefuse\(admin, \{[\s\S]*?action: 'workspace\.domain\.add_attempted',/u)
// Out of attempts already: refused without writing another, so pressing the
// button again does not push "try again" further away.
assert.match(reserve, /if \(await addAttemptsToday\(admin, workspaceId\) >= MAX_ADD_ATTEMPTS_PER_DAY\) throw tooManyAttempts\(\)/u)
assert.match(reserve, /if \(await addAttemptsToday\(admin, workspaceId\) > MAX_ADD_ATTEMPTS_PER_DAY\) throw tooManyAttempts\(\)/u)
assert.ok(reserve.indexOf('>= MAX_ADD_ATTEMPTS_PER_DAY') < reserve.indexOf('writeAuditOrRefuse('))
assert.ok(reserve.indexOf('writeAuditOrRefuse(') < reserve.indexOf('> MAX_ADD_ATTEMPTS_PER_DAY'))
assert.match(allowance, /\.eq\('workspace_id', workspaceId\)\s+\.eq\('action', 'workspace\.domain\.add_attempted'\)\s+\.gte\('created_at'/u)
assert.match(allowance, /if \(error \|\| typeof count !== 'number'\) \{\s+throw new HttpError\(503/u, 'an unreadable total is not a total under the limit')
assert.match(allowance, /new HttpError\(429, 'DOMAIN_RATE_LIMITED'/u)
assert.match(addBlock, /if \(!operator\) await reserveAddAttempt\(admin, workspaceId, user\.id, hostname\)/u)
// Whether the platform's own record is in place is asked first: neither
// answer is the owner's doing, so neither costs them an attempt.
assert.ok(addBlock.indexOf('readHostname(ownTarget)') < addBlock.indexOf('reserveAddAttempt('))
for (const outside of ['readHostname(hostname)', 'createProviderDomain(', 'deleteProviderDomain(', 'hostnamePointsAt(']) {
  assert.ok(addBlock.indexOf('reserveAddAttempt(') < addBlock.indexOf(outside), `an attempt is taken before ${outside}`)
}

// Adding the address the workspace already holds is a no-op that succeeds: a
// press repeated after a lost answer must not read as a refusal. It is
// decided before anything is counted, asked or changed.
assert.match(addBlock, /if \(Array\.isArray\(held\) && held\.some\(\(row\) => row\.hostname === hostname\)\) \{\s+return jsonResponse\(req, METHODS, 200, \{ success: true, already: true \}\)/u)
for (const later of ['DOMAIN_LIMIT_REACHED', 'reserveAddAttempt(', 'readHostname(', 'createProviderDomain(']) {
  assert.ok(addBlock.indexOf('already: true') < addBlock.indexOf(later), `the repeat is answered before ${later}`)
}
// One address through this door, checked before the provider is called.
assert.match(addBlock, /DOMAIN_LIMIT_REACHED/u)
assert.ok(addBlock.indexOf('DOMAIN_LIMIT_REACHED') < addBlock.indexOf('createProviderDomain('))
assert.ok(addBlock.indexOf('HOSTNAME_TAKEN') < addBlock.indexOf('createProviderDomain('))
// The limit is read, then the row is written, and two requests can both pass
// the read. After the insert the earliest row stands and a later one undoes
// itself, at the provider as well.
const recheck = block(addBlock, ".order('created_at', { ascending: true })", 'await writeAudit(')
assert.match(recheck, /rows\[0\]\?\.id !== inserted\.id/u)
assert.match(recheck, /\.delete\(\)\.eq\('workspace_id', workspaceId\)\.eq\('id', inserted\.id\)/u)
assert.match(recheck, /deleteProviderDomain\(provider, created\.id, hostname\)/u)
assert.match(recheck, /if \(undoError\) throw new HttpError\(500, 'DOMAIN_ADD_FAILED'/u, 'a row that could not be undone keeps its provider hostname')
assert.ok(recheck.indexOf('if (undoError)') < recheck.indexOf('deleteProviderDomain('))
assert.ok(addBlock.indexOf(".order('created_at', { ascending: true })") > addBlock.indexOf('.insert({'))

// Where workspaces have no target of their own, every agency's record points
// at the same one and does not say which workspace it was created for. Then:
// 1. A hostname that last served another workspace is not handed to whoever
// asks. Only going live counts: adding a hostname proves nothing about who
// controls it, so it must not earn a pass or block the real holder.
const holder = block(fn, 'async function lastServedWorkspace(', 'function ownTargetFor(')
assert.match(holder, /\.from\('workspace_audit_log'\)/u)
assert.match(holder, /\.eq\('action', 'workspace\.domain\.primary_set'\)/u)
assert.doesNotMatch(holder, /\.(eq|in)\([^)]*workspace\.domain\.(added|removed)/u, 'an unproven claim is not a previous holder')
assert.match(check, /if \(promoted && !wasPrimaryBefore\) \{\s+await writeAudit\(admin, \{[\s\S]*?action: 'workspace\.domain\.primary_set',/u, 'going live is what writes the entry')
assert.match(operator, /DOMAIN_NOT_SERVING/u, 'an operator can only choose a serving address for links')
assert.match(holder, /\.eq\('metadata->>hostname', hostname\)\s+\.order\('created_at', \{ ascending: false \}\)\s+\.limit\(1\)/u)
assert.match(holder, /if \(error\) throw new HttpError\(503/u, 'a failed read is not "never held"')
assert.match(
  addBlock,
  /const lastHolder = operator \|\| ownTarget \? workspaceId : await lastServedWorkspace\(admin, hostname\)/u,
  'the fallback applies only where there is no target to prove with',
)
assert.match(
  addBlock,
  /if \(lastHolder && lastHolder !== workspaceId\) \{\s+throw new HttpError\(409, 'HOSTNAME_REVIEW_REQUIRED'/u,
)
assert.ok(addBlock.indexOf("'HOSTNAME_REVIEW_REQUIRED'") < addBlock.indexOf('createProviderDomain('))
// 2. A record that points here before the address was added belongs to an
// earlier claim. Not being able to ask is a refusal too, never a pass.
const pointed = block(addBlock, 'const created = await createProviderDomain(provider, hostname, hostnameUntracked(admin))', '.insert({')
assert.match(pointed, /if \(lastHolder !== workspaceId && created\.dnsRecordValue\) \{/u)
assert.match(pointed, /hostnamePointsAt\(hostname, created\.dnsRecordValue\)\.catch\(\(\) => null\)/u)
assert.match(pointed, /if \(alreadyPointed !== false\) \{\s+await deleteProviderDomain\(provider, created\.id, hostname\)/u)
assert.match(pointed, /'DOMAIN_UNVERIFIABLE'/u)
assert.match(pointed, /'HOSTNAME_ALREADY_POINTED'/u)
assert.match(dns, /if \(status !== 0 && status !== 3\) throw new Error/u, 'a failing resolver is not an empty answer')
assert.match(dns, /if \(!response\.ok\) throw new Error/u)

// A new address starts waiting; only a check can make it live and primary.
assert.match(addBlock, /status: 'awaiting_dns',/u)
assert.doesNotMatch(block(addBlock, '.insert({', '})'), /is_primary/u, 'an address is never created as the one links use')
assert.equal([...addBlock.matchAll(/\.insert\(\{/gu)].length, 1)
// A row that could not be saved does not leave the hostname held at the provider.
assert.match(
  addBlock,
  /if \(insertError \|\| !inserted\) \{[\s\S]*?await deleteProviderDomain\(provider, created\.id, hostname\)\.catch\(\(\) => undefined\)\s+throw new HttpError\(500, 'DOMAIN_ADD_FAILED'/u,
)

// The same check the operator's button and the scheduled tick run.
assert.match(checkBlock, /checkDomain\(admin, domain, user\.id, writeAudit\)/u)
assert.match(checkBlock, /\.select\(`\$\{DOMAIN_CHECK_COLUMNS\},last_checked_at`\)/u)
// Pressed again within moments: the provider is not asked twice, and two quick
// presses cannot stand in for the two readings a serving address is owed.
assert.match(checkBlock, /const fresh = !Number\.isNaN\(lastChecked\) && Date\.now\(\) - lastChecked < CHECK_COOLDOWN_MS/u)
assert.match(checkBlock, /const \{ status \} = fresh\s+\? \{ status: domain\.status as string \}\s+: await checkDomain\(/u)
// What the owner's record actually says goes back with the status, read from
// DNS and from nowhere else.
assert.match(checkBlock, /const record = status === 'active' \? null : await diagnoseHostname\(/u)
assert.match(checkBlock, /return jsonResponse\(req, METHODS, 200, \{ success: true, status, record \}\)/u)
assert.match(dns, /export async function diagnoseHostname\(/u)
// Removal releases the hostname at whichever provider holds it, then the row.
assert.match(removeBlock, /deleteProviderDomain\(providerOfRow\(domain\.provider\), domain\.provider_domain_id, domain\.hostname\)/u)
assert.ok(removeBlock.indexOf('deleteProviderDomain(') < removeBlock.indexOf('.delete()'))

// Both changes are written down, with who made them.
assert.match(addBlock, /action: 'workspace\.domain\.added',[\s\S]*?metadata: \{ hostname, by: access\.role, \.\.\.\(existing \? \{ displaced: true \} : \{\}\) \}/u)
assert.match(removeBlock, /action: 'workspace\.domain\.removed',[\s\S]*?metadata: \{ hostname: domain\.hostname, by: access\.role \}/u)

// Hostname rules: the operator's, plus subdomains only.
const pattern = "/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/u.test(hostname)"
const reserved = "hostname === 'getonapod.com' || hostname.endsWith('.getonapod.com')"
for (const [name, source] of [['owner', fn], ['operator', operator]]) {
  assert.ok(source.includes(pattern), `${name} hostname pattern`)
  assert.ok(source.includes(reserved), `${name} reserved hostnames`)
  assert.ok(source.includes(".replace(/^https?:\\/\\//u, '')"), `${name} scheme stripping`)
}
assert.match(fn, /if \(parts\.length < 3 \|\| countryRoot \|\| hostname\.startsWith\('www\.'\)\) \{\s+throw new HttpError\(400, 'SUBDOMAIN_REQUIRED'/u)
assert.match(fn, /const countryRoot = parts\.length === 3 && endsInCountrySecondLevel\(parts\)/u, 'agency.co.uk is a root too')
assert.match(fn, /parts\.some\(\(part\) => part\.length > 63\)/u, 'a label DNS cannot hold is refused before the provider is asked')

// What the browser is told: the DNS record and the state, never the provider's ids.
const columns = fn.match(/const DOMAIN_COLUMNS = '([^']+)'/u)?.[1] ?? ''
assert.equal(
  columns,
  'id,hostname,status,is_primary,dns_record_type,dns_record_name,dns_record_value,last_error,last_checked_at,activated_at,created_at',
)
assert.doesNotMatch(columns, /provider|workspace_id/u)
assert.match(statusBlock, /platform_host: platformHost\(\)/u)
// One line is logged, and it carries a provider's error code and nothing a
// request or a provider's reply could put there.
const logged = [...fn.matchAll(/console\.(?:log|info|warn|error)\(([^\n]*)\)/gu)].map((match) => match[1])
assert.deepEqual(logged, ['`[workspace-own-domain] provider error ${error.code} (${error.status})`'])
// Which provider is behind an address, and what it said, stays with the platform.
const facing = block(fn, 'function ownerFacing(')
assert.match(fn, /return errorResponse\(req, METHODS, ownerFacing\(error\)\)/u)
assert.match(facing, /if \(!\/\^\(\?:CLOUDFLARE\|RAILWAY\)_\/u\.test\(error\.code\)\) return error/u)
assert.match(facing, /'DOMAIN_PROVIDER_UNAVAILABLE',\s+'We could not reach our hosting provider just now\./u)
assert.doesNotMatch(facing, /error\.message/u)

// The browser side: one function, the workspace named on every call.
assert.match(service, /supabase\.functions\.invoke\('workspace-own-domain', \{ body \}\)/u)
for (const action of ['status', 'add', 'check', 'remove']) {
  assert.match(service, new RegExp(`action: '${action}', workspace_id: workspaceId`, 'u'))
}

// The point of the card: the wait is said out loud, and so is the fallback.
assert.match(row, /Not live yet\. Until it is, the links in your client emails and your portal address stay on \{platformHost\}\./u)
assert.match(row, /This address is not working, so client links are on \{platformHost\}\./u)
// A claimed address is not a dead end for the domain's real holder.
assert.match(card, /\.code === 'HOSTNAME_TAKEN' && query\.data\?\.cname_target/u)
assert.match(card, /If the domain is yours, you can take it back\./u)
// The page says it checks every minute while it is open, so it does.
assert.match(row, /const AUTO_CHECK_MS = 60_000/u)
assert.match(row, /if \(document\.visibilityState === 'visible' && !busy\.current\) mutate\(true\)/u)
assert.match(row, /This page checks every minute while it is open/u)
assert.doesNotMatch(card + row, /every minute, so you can leave it/u)
assert.match(service, /cname_target: text\(data\.cname_target\),/u)
assert.match(settings, /<WorkspaceOwnDomainCard workspaceId=\{workspaceId\} \/>/u)
// Onboarding: an optional step that is done only once the address is serving
// and client links use it.
assert.match(checklist, /key: 'own-domain',[\s\S]*?required: false,\s+done: \(domainQuery\.data\?\.domains \?\? \[\]\)\.some\(\(domain\) => domain\.status === 'active' && domain\.is_primary\),/u)
assert.match(checklist, /'own-domain': 'Until your own address is live, the links in your client emails and your portal address are on getonapod\.com\./u)

console.log('workspace own domain edge contract verified')
