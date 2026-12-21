#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$repo_root"

deno_bin="${DENO_BIN:-deno}"
if ! command -v "$deno_bin" >/dev/null 2>&1; then
  echo "Deno is required. Install Deno 2.5.2 or set DENO_BIN to that executable." >&2
  exit 1
fi

deno_version="$($deno_bin --version | sed -n '1s/^deno \([^ ]*\).*/\1/p')"
if [[ "$deno_version" != '2.5.2' ]]; then
  echo "Deno 2.5.2 is required; found ${deno_version:-unknown}." >&2
  exit 1
fi

if [[ ! -f deno.lock ]]; then
  echo "deno.lock is required for deterministic Edge Function validation." >&2
  exit 1
fi

mapfile -d '' edge_files < <(
  find supabase/functions -mindepth 2 -maxdepth 2 -type f -name index.ts -print0 |
    sort -z
)

expected_count=129
if [[ "${#edge_files[@]}" -ne "$expected_count" ]]; then
  echo "Expected $expected_count Edge Function entrypoints; found ${#edge_files[@]}." >&2
  exit 1
fi

export DENO_DIR="${DENO_DIR:-${TMPDIR:-/tmp}/getonapod-deno-cache}"
"$deno_bin" cache \
  --quiet \
  --frozen \
  --lock=deno.lock \
  --node-modules-dir=none \
  "${edge_files[@]}"
"$deno_bin" check \
  --frozen \
  --lock=deno.lock \
  --node-modules-dir=none \
  "${edge_files[@]}"

"$deno_bin" test \
  --frozen \
  --lock=deno.lock \
  --node-modules-dir=none \
  --allow-env=ALLOWED_ORIGIN,ALLOWED_ORIGINS,APP_URL,ENVIRONMENT,WEB_URL,ANTHROPIC_API_KEY,PODSCAN_API_KEY,OPENAI_API_KEY,BLITZ_API_KEY,WINNR_API_TOKEN,TEXT_AI_PROVIDER,OPENROUTER_API_KEY,INSTANTLY_CREDENTIAL_ENCRYPTION_KEY,EMAILBISON_ALLOWED_HOST_SUFFIXES,CREDIT_ENFORCEMENT_ENABLED,SUPABASE_SERVICE_ROLE_KEY,GOOGLE_OAUTH_CLIENT_ID,GOOGLE_OAUTH_CLIENT_SECRET,N8N_EMAIL_WEBHOOK_URL,N8N_EMAIL_WEBHOOK_SECRET \
  supabase/functions/_shared/accountContextDto.test.ts \
  supabase/functions/_shared/auditEntity.test.ts \
  supabase/functions/_shared/clientFitProfile.test.ts \
  supabase/functions/_shared/clientImages.test.ts \
  supabase/functions/_shared/clientNotify.test.ts \
  supabase/functions/_shared/clientPortalAccess.test.ts \
  supabase/functions/_shared/compatibilityPrompt.test.ts \
  supabase/functions/_shared/domainDns.test.ts \
  supabase/functions/_shared/cors.test.ts \
  supabase/functions/_shared/mcpProtocol.test.ts \
  supabase/functions/_shared/sourceIp.test.ts \
  supabase/functions/_shared/finderScans.test.ts \
  supabase/functions/_shared/flatBilling.test.ts \
  supabase/functions/_shared/textAi.test.ts \
  supabase/functions/_shared/openRouter.test.ts \
  supabase/functions/_shared/textAiKeys.test.ts \
  supabase/functions/_shared/workspaceAiModels.test.ts \
  supabase/functions/_shared/aiStepProbes.test.ts \
  supabase/functions/_shared/textAiReview.test.ts \
  supabase/functions/_shared/subscriptionCheckout.test.ts \
  supabase/functions/_shared/checkoutEmail.test.ts \
  supabase/functions/_shared/providerErrors.test.ts \
  supabase/functions/_shared/fitExplanations.test.ts \
  supabase/functions/_shared/guestResourceContent.test.ts \
  supabase/functions/_shared/inboxSdr.test.ts \
  supabase/functions/_shared/campaignConversations.test.ts \
  supabase/functions/_shared/hostContactDiscovery.test.ts \
  supabase/functions/_shared/catalogContacts.test.ts \
  supabase/functions/_shared/podcastCatalogQuery.test.ts \
  supabase/functions/_shared/podcastCsv.test.ts \
  supabase/functions/_shared/pitchRecipients.test.ts \
  supabase/functions/_shared/instantly.test.ts \
  supabase/functions/_shared/outreachProviders.test.ts \
  supabase/functions/_shared/emailBison.test.ts \
  supabase/functions/_shared/reachInbox.test.ts \
  supabase/functions/_shared/autopilotSearch.test.ts \
  supabase/functions/_shared/podcastEpisodes.test.ts \
  supabase/functions/_shared/podscan.test.ts \
  supabase/functions/_shared/podcastExportDedupe.test.ts \
  supabase/functions/_shared/pitchAngles.test.ts \
  supabase/functions/_shared/pitchFollowUps.test.ts \
  supabase/functions/_shared/pitchGreeting.test.ts \
  supabase/functions/_shared/podcastRefresh.test.ts \
  supabase/functions/_shared/podcastSearch.test.ts \
  supabase/functions/_shared/promptModels.test.ts \
  supabase/functions/_shared/promptRequirements.test.ts \
  supabase/functions/_shared/promptVariables.test.ts \
  supabase/functions/_shared/publicRateLimit.test.ts \
  supabase/functions/_shared/queryQuality.test.ts \
  supabase/functions/_shared/showText.test.ts \
  supabase/functions/_shared/stripeSignature.test.ts \
  supabase/functions/_shared/workspaceCredentials.test.ts \
  supabase/functions/_shared/gmailConnection.test.ts \
  supabase/functions/_shared/smtpClient.test.ts \
  supabase/functions/_shared/smtpConnection.test.ts \
  supabase/functions/_shared/workspaceAiKeys.test.ts \
  supabase/functions/_shared/workspaceRole.test.ts \
  supabase/functions/send-outreach-webhook/webhookTarget.test.ts
