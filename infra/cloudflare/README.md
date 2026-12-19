# Cloudflare for SaaS — custom domain infrastructure

The pieces a tenant hostname needs that do not live in an edge function. Kept
here because they were configured once by hand and would otherwise exist only
in the Cloudflare dashboard, where nothing reviews them and nothing can
recreate them.

## Why the worker exists

Two reasons. The second is the one that is easy to miss.

Railway routes by `Host` and serves its own certificate for an SNI it does not
recognise. A tenant hostname sent to it unchanged is refused with a 526 before
it is even routed — a hostname that resolves, issues a certificate, reports
healthy on every status, and serves nothing.

Cloudflare can override the origin per custom hostname (`custom_origin_server`)
but overriding the SNI (`custom_origin_sni`) is Enterprise-only, and was
refused on this account. So the rewrite happens in `saas-origin-worker.js`,
which every custom hostname is routed through.

Verified by hand: without the route the hostname 526s, with it the app is
served.

Second, `index.html` is one static bundle for every hostname and its head is
the platform's — `og:url` pointed at getonapod.com, `og:image` was our artwork
on our domain, `og:site_name` and the title said Get On A Pod. The app corrects
the visible page in the browser, but link preview crawlers (iMessage, Slack,
WhatsApp) never run JavaScript, so an agency's client pasting their own
dashboard link got a card branded by us and pointing at us. The worker rewrites
the head per hostname using the brand from `resolve-workspace-domain`, and
falls back to a neutral "Client Portal" rather than the platform's name when a
lookup fails or the hostname has no workspace.

Third, the origin serves the platform's marketing site at `/` and at
`/platform`, `/blog`, `/signup`, `/login` and the rest, to any hostname that
asks. An agency's client who trimmed their dashboard link or typed the
subdomain on its own landed on our sales page under the agency's tab title. So
on an agency's domain the worker answers every page that is not a client page
(`/portal`, `/client`, `/prospect`, `/onboarding`) with a temporary redirect to
`/portal/login`, serves a `robots.txt` that disallows everything, and has no
sitemap. Files the client pages load pass through as before, and so does
`/.well-known/`. The team app has never worked on an agency's domain (its
functions accept calls only from the platform's own origin), so nothing that
worked is taken away.

`getonapod.com` is not routed through the worker, so the marketing site keeps
its own SEO untouched.

## What is configured

- **Fallback origin** `ssl.getonapod.com` — a proxied CNAME on the
  `getonapod.com` zone pointing at the Railway service. Custom hostnames route
  here by default.
- **Worker** `saas-origin` — the source in this directory.
- **Worker route per hostname** — `<hostname>/*`, created and deleted alongside
  the custom hostname by `_shared/cloudflareSaas.ts`. A hostname without its
  route 526s, so the two are managed together.
- **Per-workspace CNAME targets** (optional, and what makes owner self-serve
  safe) — a proxied wildcard record `*.sites` on the `getonapod.com` zone
  pointing at `ssl.getonapod.com`, with the Supabase secret
  `CLOUDFLARE_SAAS_CNAME_BASE=sites.getonapod.com`. See below.

## Whose hostname is it

Every agency used to point its record at `ssl.getonapod.com`. That record says
the domain's holder chose this platform; it cannot say which workspace they
chose it for. While only an operator attached domains that did not matter. Once
owners add their own (`workspace-own-domain`) it does: a record left behind
after an address is removed would serve whichever workspace typed that hostname
next, and a workspace that typed somebody else's hostname first would hold it.

So each workspace gets a target of its own, `w<20 hex>.sites.getonapod.com`,
derived from its id (`_shared/domainDns.ts`). The wildcard record sends all of
them to the same fallback origin, so Cloudflare treats them exactly like the
shared target. What changes is on our side:

- **Going live needs the record to name the workspace.** `_shared/domainCheck.ts`
  holds an address at "waiting" until its CNAME is the target of the workspace
  that holds the row, whatever Cloudflare says. Cloudflare will issue a
  certificate for any record that reaches the zone; only rows with status
  `active` are ever resolved to a workspace, so that is the gate.
- **A claim is only a claim.** An owner whose target a hostname's record
  already names takes the hostname from whoever claimed it. One whose target it
  does not name is refused. Nobody without the domain's DNS can take or keep one.
- **A serving address that stops naming its workspace** (the record was moved
  to another workspace) drops back to waiting after two consecutive checks.
- **A DNS resolver outage** never takes a serving address down and never lets
  one go live.

Addresses attached before this, and any an operator attaches from the admin
page, carry `ssl.getonapod.com` as their record and are not asked for proof.

With `CLOUDFLARE_SAAS_CNAME_BASE` unset, owner self-serve still works on the
shared target, with weaker rules: a hostname that last served another workspace
is refused, and so is one whose record already points here before it is added.

To switch it on:

1. Cloudflare dashboard → `getonapod.com` → DNS → Records → Add record:
   Type `CNAME`, Name `*.sites`, Target `ssl.getonapod.com`, Proxy status
   **Proxied**.
2. Confirm it resolves: `dig +short anything.sites.getonapod.com` returns
   Cloudflare addresses.
3. `npx supabase secrets set CLOUDFLARE_SAAS_CNAME_BASE=sites.getonapod.com`.

Until step 1 is done the secret must stay unset: with it set and no record
behind it, adding an address is refused (`DOMAIN_SETUP_INCOMPLETE`) rather than
handing out a value that leads nowhere.

## Deploying a change to the worker

The script is uploaded as an ES module. Note `filename=worker.js`: Cloudflare
matches the module against the part's *filename*, not its field name, and
without it the upload is refused with "No such module: worker.js".

```
curl -X PUT \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  "https://api.cloudflare.com/client/v4/accounts/$ACCOUNT_ID/workers/scripts/saas-origin" \
  -F 'metadata={"main_module":"worker.js","compatibility_date":"2026-06-01"};type=application/json' \
  -F "worker.js=@infra/cloudflare/saas-origin-worker.js;type=application/javascript+module;filename=worker.js"
```

After deploying, load a client page on a live tenant hostname and confirm a
200 **and** that the head carries the agency's name rather than the
platform's, then confirm the bare hostname goes to the portal sign-in:

```
curl -s https://<tenant-host>/portal/login | grep -E '<title>|og:site_name|og:url'
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://<tenant-host>/
```

The second line should print `302 https://<tenant-host>/portal/login`. The
behaviour is covered by `npm run test:saas-origin-worker`, which runs the
worker itself against a stubbed origin.

Every agency domain runs through this script, so a broken deploy takes all of
them down at once.

## Secrets

`SUPABASE_URL` and `SUPABASE_ANON_KEY` are set as worker secrets and used only
to call `resolve-workspace-domain`, which is public and unauthenticated. The
anon key is the same value the browser bundle already ships.

## Known limits

- **Workers free tier is 100,000 requests/day, account-wide.** Every asset on
  every tenant page load passes through the worker, so this is a shared ceiling
  across all agency domains — exceeding it fails them all together.
- **Orange-to-orange**: an agency whose own domain is on Cloudflare *and*
  proxied needs Cloudflare to enable that. DNS-only works normally.
- **One cache key for every tenant.** See the warning in the worker source —
  safe only while the origin serves one static bundle.
