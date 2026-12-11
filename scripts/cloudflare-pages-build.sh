#!/usr/bin/env bash
# Build command of the Cloudflare Pages project "deeds-not-words-3".
#
# 1. Builds the game (Pages then publishes ./dist).
# 2. Deploys the classroom multiplayer relay Worker (worker/wrangler.jsonc), so the game
#    and the relay always ship together:
#      - main:           `wrangler deploy` (live at deeds.mrwilliams.co.uk/ws)
#      - other branches: `wrangler versions upload` (a preview version; live traffic is untouched)
#    It uses RELAY_DEPLOY_TOKEN and CLOUDFLARE_ACCOUNT_ID, set in the Pages project's
#    environment variables (the token is an encrypted secret there, never in the repo).
#    If the relay deploy fails, the build fails and nothing new is published.
set -euo pipefail

npm run build

if [ -z "${RELAY_DEPLOY_TOKEN:-}" ]; then
  echo "RELAY_DEPLOY_TOKEN is not set: skipping the multiplayer relay deploy."
  exit 0
fi

export CLOUDFLARE_API_TOKEN="$RELAY_DEPLOY_TOKEN"
export WRANGLER_SEND_METRICS=false

if [ "${CF_PAGES_BRANCH:-}" = "main" ]; then
  echo "Deploying the multiplayer relay (main)…"
  npx wrangler deploy -c worker/wrangler.jsonc
else
  echo "Uploading a preview version of the multiplayer relay (${CF_PAGES_BRANCH:-unknown branch})…"
  npx wrangler versions upload -c worker/wrangler.jsonc --message "Pages preview: ${CF_PAGES_BRANCH:-unknown}"
fi
