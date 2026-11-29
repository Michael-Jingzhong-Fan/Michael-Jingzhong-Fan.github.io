#!/usr/bin/env bash
# Upgrade the existing VPS deployment. The web password is entered privately at the terminal.
set -Eeuo pipefail
umask 077
app_dir=/opt/in-between
repo_url=https://github.com/Michael-Jingzhong-Fan/Michael-Jingzhong-Fan.github.io.git
mode=${1:-upgrade}
if [[ $mode == --help ]]; then echo 'Usage: sudo bash enable-private-releases.sh [upgrade|--configure-only|--reset-password]'; exit 0; fi
[[ $# -le 1 && ( $mode == upgrade || $mode == --configure-only || $mode == --reset-password ) ]] || { echo 'Invalid option.' >&2; exit 2; }
[[ $(id -u) == 0 ]] || { echo 'Run this on the VPS with sudo.' >&2; exit 1; }
cd "$app_dir"
[[ $(git remote get-url origin) == "$repo_url" && $(git branch --show-current) == recovery/in-between ]] || { echo 'Unexpected checkout; stopping.' >&2; exit 1; }
initial_sha=$(git rev-parse HEAD)
if [[ -d .releases/jobs ]]; then
  python3 - <<'PY_CHECK'
import json
from pathlib import Path
for p in Path('.releases/jobs').glob('*.json'):
    if not p.is_symlink() and json.loads(p.read_text()).get('status') in ['queued','running']:
        raise SystemExit('A release job is active. Finish it before upgrading the release worker.')
PY_CHECK
fi
if [[ $mode == upgrade ]]; then
  [[ -z $(git status --porcelain) ]] || { echo 'The checkout has local edits; stopping to preserve them.' >&2; exit 1; }
  git fetch origin recovery/in-between
  git merge --ff-only origin/recovery/in-between
fi
command -v python3 >/dev/null || { apt-get update; DEBIAN_FRONTEND=noninteractive apt-get install -y python3; }
if [[ ! -f .env.gate || $mode == --reset-password ]]; then
  echo 'Choose the site-wide password. Enter your existing password here to reuse it.'
  IFS= read -r -s -p 'Site password: ' site_password </dev/tty
  echo
  IFS= read -r -s -p 'Repeat password: ' confirmation </dev/tty
  echo
  [[ $site_password == "$confirmation" ]] || { echo 'Passwords did not match. Nothing changed.' >&2; exit 1; }
  options=("--initial=$initial_sha")
  if [[ $mode == --reset-password ]]; then options+=(--replace); fi
  printf '%s' "$site_password" | node scripts/configure-private.mjs "${options[@]}"
  unset site_password confirmation
fi
python3 scripts/releases.py init
compose=(docker compose --env-file .env.deploy --env-file .env.gate)
if [[ -f .env.push ]]; then compose+=(--env-file .env.push); fi
if [[ -f .env.release ]]; then compose+=(--env-file .env.release); fi
"${compose[@]}" build gate
"${compose[@]}" up -d --no-build --wait --wait-timeout 180 db api web gate
cat > /etc/systemd/system/in-between-releases.service <<'UNIT'
[Unit]
Description=Private preview and publication worker for The In-Between
After=docker.service network-online.target
Requires=docker.service
Wants=network-online.target
[Service]
Type=simple
User=root
WorkingDirectory=/opt/in-between
ExecStart=/usr/bin/python3 /opt/in-between/scripts/releases.py worker
Restart=on-failure
RestartSec=5
UMask=0077
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable in-between-releases.service
systemctl restart in-between-releases.service
if [[ $mode != --configure-only ]]; then
  # A mounted Caddyfile update alone does not trigger a configuration reload.
  "${compose[@]}" --profile https up -d --no-build --no-deps --force-recreate --wait caddy
  echo 'Checking the private gateway over HTTPS…'
  curl -fsS --retry 12 --retry-delay 5 --retry-all-errors --max-time 15 https://michaelfan.dev/_access/ready
  status=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' https://michaelfan.dev/api/entries)
  [[ $status == 401 ]] || { echo "Privacy check failed: anonymous content API returned $status instead of 401." >&2; exit 1; }
fi
echo
echo 'The private gateway is ready. Browser sign-in can be remembered for 30 days.'
echo 'Developer previews: https://michaelfan.dev/_releases (unlock with your Studio ADMIN_KEY).'
echo 'GitHub pushes do not publish automatically. Build a private preview, test it, then explicitly Publish.'
echo 'Published content and photos remain on the production database. Preview test edits are not promoted.'
