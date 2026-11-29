#!/usr/bin/env bash
set -euo pipefail
umask 077
if [[ -f .env.gate ]]; then echo "Private releases are enabled. Use scripts/releases.py stage instead of direct publication." >&2; exit 2; fi
# Run from the trusted application checkout on the server; secrets stay in .env.deploy.
[[ $# == 2 && $1 =~ ^[0-9a-f]{40}$ && $2 =~ ^ghcr.io/[a-z0-9_.-]+/[a-z0-9_.-]+$ ]] || { echo 'Usage: deploy-images.sh COMMIT_SHA ghcr.io/owner/repository' >&2; exit 2; }
[[ -f .env.deploy ]] || { echo 'Configure the server first.' >&2; exit 2; }
printf 'API_IMAGE=%s-api:%s\nWEB_IMAGE=%s-web:%s\n' "$2" "$1" "$2" "$1" > .env.release.next
compose=(docker compose --env-file .env.deploy)
if [[ -f .env.push ]]; then compose+=(--env-file .env.push); fi
"${compose[@]}" --env-file .env.release.next pull api web
if [[ -f .env.release ]]; then cp .env.release .env.release.previous; fi
mv .env.release.next .env.release
"${compose[@]}" --env-file .env.release --profile https up -d --no-build --wait
# Volumes and credentials are preserved. Database migrations run before API readiness.
echo "Deployed $1. Check /api/health and the browser; keep a pre-release backup."
