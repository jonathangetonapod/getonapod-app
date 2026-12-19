// Runs the Cloudflare worker that fronts every agency domain against a stubbed
// origin. Every custom hostname goes through this one script, so what it
// redirects and what it leaves alone is asserted on the real code path rather
// than on its source text.
import assert from 'node:assert/strict'

import worker from '../infra/cloudflare/saas-origin-worker.js'

const HOST = 'podcasts.agency.test'
const env = { SUPABASE_URL: 'https://project.supabase.test', SUPABASE_ANON_KEY: 'anon' }

let originCalls = []
globalThis.fetch = async (input) => {
  const request = input instanceof Request ? input : new Request(input)
  const url = new URL(request.url)
  if (url.hostname === 'project.supabase.test') {
    return new Response(JSON.stringify({ workspace: { workspace_name: 'Agency' } }), {
      headers: { 'content-type': 'application/json' },
    })
  }
  originCalls.push({ url, forwardedHost: request.headers.get('x-forwarded-host'), method: request.method })
  // An intake link ends in a signature with dots in it, and is still a page.
  const html = !/\.(?:js|css|png|ico|svg|woff2?)$/iu.test(url.pathname) && !/^\/(?:\.well-known|cdn-cgi)\//u.test(url.pathname)
  return new Response(html ? '<html><head><title>Get On A Pod</title></head></html>' : 'bytes', {
    headers: { 'content-type': html ? 'text/html; charset=utf-8' : 'application/octet-stream' },
  })
}
// The head rewrite is Cloudflare's own machinery; here it only has to be
// reached for documents and nothing else.
let rewrites = 0
globalThis.HTMLRewriter = class {
  on() { return this }
  transform(response) { rewrites += 1; return response }
}

async function ask(path, init) {
  originCalls = []
  const response = await worker.fetch(new Request(`https://${HOST}${path}`, init), env)
  return { response, originCalls }
}

// The platform's own pages never reach an agency's visitor.
for (const path of [
  '/', '/platform', '/blog', '/blog/some-post', '/podcast', '/podcast-guesting', '/resources', '/privacy',
  '/terms', '/what-to-expect', '/signup', '/login', '/app', '/app/settings', '/admin/login', '/accept-invite',
  '/reset-password', '/mcp', '/index.html', '/platform.html', '/onboarding-not-a-client-page',
]) {
  const { response, originCalls: calls } = await ask(path)
  assert.equal(response.status, 302, `${path} is redirected`)
  assert.equal(response.headers.get('location'), `https://${HOST}/portal/login`, `${path} goes to the portal sign-in`)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(calls.length, 0, `${path} never asks the origin`)
}

// A query string on the way in is not carried to the sign-in page.
assert.equal(
  (await ask('/?utm_source=x&b=someone')).response.headers.get('location'),
  `https://${HOST}/portal/login`,
)

// Client pages are served, from the origin, with the agency's hostname kept.
for (const path of [
  '/portal', '/portal/login', '/portal/reset?token=abc', '/portal/dashboard', '/client/acme-co',
  '/prospect/jane-doe', '/onboarding/token.1.signature',
]) {
  rewrites = 0
  const { response, originCalls: calls } = await ask(path)
  assert.equal(response.status, 200, `${path} is served`)
  assert.equal(calls.length, 1, `${path} is fetched from the origin`)
  assert.equal(calls[0].url.hostname, 'authority-lab-website-production.up.railway.app')
  assert.equal(calls[0].url.pathname + calls[0].url.search, path)
  assert.equal(calls[0].forwardedHost, HOST)
  assert.equal(rewrites, 1, `${path} has its head rewritten`)
}

// The files those pages load pass through untouched.
for (const path of [
  '/assets/index-abc123.js', '/assets/index-abc123.css', '/onboarding-link-preview.png?accent=0d1b2a',
  '/client-dashboard-share.png', '/favicon.ico',
]) {
  rewrites = 0
  const { response, originCalls: calls } = await ask(path)
  assert.equal(response.status, 200, `${path} is served`)
  assert.equal(calls.length, 1)
  assert.equal(rewrites, 0, `${path} is not rewritten`)
}

// Certificate validation is answered for the hostname itself.
for (const path of ['/.well-known/acme-challenge/token', '/.well-known/cf-custom-hostname-challenge/id', '/cdn-cgi/trace']) {
  const { response, originCalls: calls } = await ask(path)
  assert.notEqual(response.status, 302, `${path} is left alone`)
  assert.equal(calls.length, 1)
}

// Nothing here is indexable, and nothing points a crawler at the platform.
const robots = (await ask('/robots.txt')).response
assert.equal(robots.status, 200)
assert.equal(await robots.text(), 'User-agent: *\nDisallow: /\n')
for (const path of ['/sitemap.xml', '/sitemap-blog.xml', '/site.webmanifest']) {
  const { response, originCalls: calls } = await ask(path)
  assert.equal(response.status, 404, `${path} does not exist on an agency domain`)
  assert.equal(calls.length, 0)
}

// Only reads are decided at the edge: a submission is never bounced.
const post = await ask('/', { method: 'POST', body: '{}' })
assert.equal(post.response.status, 200)
assert.equal(post.originCalls.length, 1)
const head = await ask('/', { method: 'HEAD' })
assert.equal(head.response.status, 302)

// A failing origin still answers with the plain message, not a raw error.
globalThis.fetch = async () => { throw new Error('origin down') }
const down = await worker.fetch(new Request(`https://${HOST}/portal/login`), env)
assert.equal(down.status, 502)
assert.match(await down.text(), /temporarily unavailable/u)
// ...and the redirect needs no origin at all.
assert.equal((await worker.fetch(new Request(`https://${HOST}/`), env)).status, 302)

console.log('saas origin worker behaviour verified')
