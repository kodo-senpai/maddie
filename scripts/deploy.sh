#!/usr/bin/env bash
# Deploy Maddie backend (Cloudflare Worker) and frontend (Cloudflare Pages).
# Usage: bash scripts/deploy.sh
# Needs: wrangler logged in (`npx wrangler login`)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "== Deploying worker (maddie-api)"
(cd worker && npx wrangler deploy)

echo "== Deploying frontend (Pages project: maddie)"
npx wrangler pages deploy frontend --project-name maddie --branch main --commit-dirty=true

echo "Done."
echo "App:     https://maddie-dtx.pages.dev/app/"
echo "Landing: https://maddie-dtx.pages.dev/"
echo "API:     https://maddie-api.kodo-senpai.workers.dev"
