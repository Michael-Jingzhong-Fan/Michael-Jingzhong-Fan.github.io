#!/usr/bin/env bash
set -euo pipefail
set -o noclobber
umask 077
[[ $# == 0 || ( $# == 1 && $1 == --leave-stopped ) ]] || { echo "Usage: backup.sh [--leave-stopped]" >&2; exit 2; }
leave_stopped=${1:-}
mkdir -p backups
stamp=$(date -u +%Y%m%dT%H%M%SZ)
compose=(docker compose --env-file .env.deploy)
if [[ -f .env.gate ]]; then compose+=(--env-file .env.gate); fi
if [[ -f .env.push ]]; then compose+=(--env-file .env.push); fi
if [[ -f .env.release ]]; then compose+=(--env-file .env.release); fi
# Briefly stop writers so the database and uploads form one consistent backup set.
services=$("${compose[@]}" ps --services --status running)
writers=()
for service in api web; do if [[ $'\n'"$services"$'\n' == *$'\n'"$service"$'\n'* ]]; then writers+=("$service"); fi; done
resume(){ if ((${#writers[@]})); then "${compose[@]}" up -d --no-build --wait "${writers[@]}" >/dev/null; fi; }
if [[ $leave_stopped != --leave-stopped ]]; then trap resume EXIT; fi
if ((${#writers[@]})); then "${compose[@]}" stop "${writers[@]}"; fi
"${compose[@]}" exec -T db pg_dump -U inbetween -d inbetween -Fc > "backups/$stamp.dump"
"${compose[@]}" run --rm --no-deps -T --user root --entrypoint tar api -C /data -czf - uploads > "backups/$stamp-uploads.tar.gz"
echo "Created matching backups/$stamp.dump and uploads archive. Copy both off-host; back up .env files privately."
