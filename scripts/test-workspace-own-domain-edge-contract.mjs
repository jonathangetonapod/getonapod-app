import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const fn = readFileSync('supabase/functions/workspace-own-domain/index.ts', 'utf8')
const dns = readFileSync('supabase/functions/_shared/domainDns.ts', 'utf8')
const operator = readFileSync('supabase/functions/workspace-domains/index.ts', 'utf8')
const config = readFileSync('supabase/config.toml', 'utf8')
const service = readFileSync('src/services/workspaceOwnDomain.ts', 'utf8')
const card = readFileSync('src/components/workspace/WorkspaceOwnDomainCard.tsx', 'utf8')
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
assert.equal(reads.length, 9, 'every workspace_domains query is accounted for')
const unscoped = reads.filter((query) => !/\.eq\('workspace_id', workspaceId\)/u.test(query) && !/workspace_id: workspaceId/u.test(query))
assert.equal(unscoped.length, 1)
assert.match(unscoped[0], /\.select\('id'\)\s+\.eq\('hostname', hostname\)\s+\.maybeSingle\(\)/u)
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
assert.match(card, /view\?\.can_manage && domain\.status !== 'disabled' && \(/u, 'no Remove button on a turned-off address')
// A hostname another agency holds is refused without naming the holder.
const takenBlock = block(addBlock, ".eq('hostname', hostname)", 'const provider = providerForNewDomains()')
assert.match(takenBlock, /HOSTNAME_TAKEN/u)
assert.doesNotMatch(takenBlock, /workspace_id|workspaces|\.name/u)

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
assert.match(recheck, /deleteProviderDomain\(provider, created\.id\)/u)
assert.ok(addBlock.indexOf(".order('created_at', { ascending: true })") > addBlock.indexOf('.insert({'))

// Whose hostname is it? Every agency's record points at the same target, so
// a correct record does not say which workspace it was created for.
// 1. A hostname another workspace held last is not handed to whoever asks.
const holder = block(fn, 'async function lastHolderOf(', 'function platformHost()')
assert.match(holder, /\.from\('workspace_audit_log'\)/u)
assert.match(holder, /\.in\('action', \['workspace\.domain\.added', 'workspace\.domain\.removed'\]\)/u)
assert.match(holder, /\.eq\('metadata->>hostname', hostname\)\s+\.order\('created_at', \{ ascending: false \}\)\s+\.limit\(1\)/u)
assert.match(holder, /if \(error\) throw new HttpError\(503/u, 'a failed read is not "never held"')
assert.match(
  addBlock,
  /if \(lastHolder && lastHolder !== workspaceId\) \{\s+throw new HttpError\(409, 'HOSTNAME_REVIEW_REQUIRED'/u,
)
assert.ok(addBlock.indexOf("'HOSTNAME_REVIEW_REQUIRED'") < addBlock.indexOf('createProviderDomain('))
// 2. A record that points here before the address was added belongs to an
// earlier claim. Not being able to ask is a refusal too, never a pass.
const pointed = block(addBlock, 'const created = await createProviderDomain(provider, hostname)', '.insert({')
assert.match(pointed, /if \(lastHolder !== workspaceId && created\.dnsRecordValue\) \{/u)
assert.match(pointed, /hostnamePointsAt\(hostname, created\.dnsRecordValue\)\.catch\(\(\) => null\)/u)
assert.match(pointed, /if \(alreadyPointed !== false\) \{\s+await deleteProviderDomain\(provider, created\.id\)/u)
assert.match(pointed, /'DOMAIN_UNVERIFIABLE'/u)
assert.match(pointed, /'HOSTNAME_ALREADY_POINTED'/u)
assert.match(dns, /if \(status !== 0 && status !== 3\) throw new Error/u, 'a failing resolver is not an empty answer')
assert.match(dns, /if \(!response\.ok\) throw new Error/u)

// A new address starts waiting; only a check can make it live and primary.
assert.match(addBlock, /status: 'awaiting_dns',/u)
assert.doesNotMatch(addBlock, /is_primary/u, 'an address is never created as the one links use')
// A row that could not be saved does not leave the hostname held at the provider.
assert.match(
  addBlock,
  /if \(insertError \|\| !inserted\) \{[\s\S]*?await deleteProviderDomain\(provider, created\.id\)\.catch\(\(\) => undefined\)\s+throw new HttpError\(500, 'DOMAIN_ADD_FAILED'/u,
)

// The same check the operator's button and the scheduled tick run.
assert.match(checkBlock, /checkDomain\(admin, domain, user\.id, writeAudit\)/u)
assert.match(checkBlock, /\.select\(DOMAIN_CHECK_COLUMNS\)/u)
// Removal releases the hostname at whichever provider holds it, then the row.
assert.match(removeBlock, /deleteProviderDomain\(providerOfRow\(domain\.provider\), domain\.provider_domain_id\)/u)
assert.ok(removeBlock.indexOf('deleteProviderDomain(') < removeBlock.indexOf('.delete()'))

// Both changes are written down, with who made them.
assert.match(addBlock, /action: 'workspace\.domain\.added',[\s\S]*?metadata: \{ hostname, by: access\.role \}/u)
assert.match(removeBlock, /action: 'workspace\.domain\.removed',[\s\S]*?metadata: \{ hostname: domain\.hostname, by: access\.role \}/u)

// Hostname rules: the operator's, plus subdomains only.
const pattern = "/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/u.test(hostname)"
const reserved = "hostname === 'getonapod.com' || hostname.endsWith('.getonapod.com')"
for (const [name, source] of [['owner', fn], ['operator', operator]]) {
  assert.ok(source.includes(pattern), `${name} hostname pattern`)
  assert.ok(source.includes(reserved), `${name} reserved hostnames`)
  assert.ok(source.includes(".replace(/^https?:\\/\\//u, '')"), `${name} scheme stripping`)
}
assert.match(fn, /if \(hostname\.split\('\.'\)\.length < 3 \|\| hostname\.startsWith\('www\.'\)\) \{\s+throw new HttpError\(400, 'SUBDOMAIN_REQUIRED'/u)

// What the browser is told: the DNS record and the state, never the provider's ids.
const columns = fn.match(/const DOMAIN_COLUMNS = '([^']+)'/u)?.[1] ?? ''
assert.equal(
  columns,
  'id,hostname,status,is_primary,dns_record_type,dns_record_name,dns_record_value,last_error,last_checked_at,activated_at,created_at',
)
assert.doesNotMatch(columns, /provider|workspace_id/u)
assert.match(statusBlock, /platform_host: platformHost\(\)/u)
assert.doesNotMatch(fn, /console\.(log|info|warn|error)/u)

// The browser side: one function, the workspace named on every call.
assert.match(service, /supabase\.functions\.invoke\('workspace-own-domain', \{ body \}\)/u)
for (const action of ['status', 'add', 'check', 'remove']) {
  assert.match(service, new RegExp(`action: '${action}', workspace_id: workspaceId`, 'u'))
}

// The point of the card: the wait is said out loud, and so is the fallback.
assert.match(card, /Not live yet\. Until it is, the links in your client emails and your portal address stay on \{platformHost\}\./u)
assert.match(card, /This address is not working, so client links are on \{platformHost\}\./u)
assert.match(settings, /<WorkspaceOwnDomainCard workspaceId=\{workspaceId\} \/>/u)
// Onboarding: an optional step that is done only once the address is serving
// and client links use it.
assert.match(checklist, /key: 'own-domain',[\s\S]*?required: false,\s+done: \(domainQuery\.data\?\.domains \?\? \[\]\)\.some\(\(domain\) => domain\.status === 'active' && domain\.is_primary\),/u)
assert.match(checklist, /'own-domain': 'Until your own address is live, the links in your client emails and your portal address are on getonapod\.com\./u)

console.log('workspace own domain edge contract verified')
