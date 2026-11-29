#!/usr/bin/env bash
# Ubuntu VPS installation for michaelfan.dev. Run with sudo on the intended VPS.
set -Eeuo pipefail
umask 077
app_dir=/opt/in-between
repo_url=https://github.com/Michael-Jingzhong-Fan/Michael-Jingzhong-Fan.github.io.git
branch=recovery/in-between
site_origin=https://michaelfan.dev
mode=${1:-install}
usage(){ echo 'Usage: sudo bash bootstrap-server.sh [install|--enable-https|--help]'; }
if [[ $mode == --help ]]; then usage; exit 0; fi
if [[ $# -gt 1 || ( $mode != install && $mode != --enable-https ) ]]; then usage >&2; exit 2; fi
[[ $(id -u) == 0 ]] || { echo 'Run this installer with sudo on your VPS.' >&2; exit 1; }
trap 'echo "Setup stopped at line $LINENO. Existing credentials and data were preserved; inspect the error above before retrying." >&2' ERR

if [[ $mode == install ]]; then
  if [[ -f $app_dir/.env.gate ]]; then echo 'Private releases are configured. Use the developer release panel instead of rebuilding published image tags.' >&2; exit 2; fi
  . /etc/os-release
  [[ $ID == ubuntu && ( $VERSION_ID == 24.04 || $VERSION_ID == 26.04 ) ]] || { echo 'This installer supports Ubuntu 24.04 or 26.04.' >&2; exit 1; }
  echo 'Installing system prerequisites…'
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y ca-certificates curl git nodejs
  if ! docker compose version >/dev/null 2>&1; then
    echo 'Installing Docker Engine and Compose from Docker’s signed Ubuntu repository…'
    install -m 0755 -d /etc/apt/keyrings
    curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
    chmod a+r /etc/apt/keyrings/docker.asc
    arch=$(dpkg --print-architecture)
    printf 'Types: deb\nURIs: https://download.docker.com/linux/ubuntu\nSuites: %s\nComponents: stable\nArchitectures: %s\nSigned-By: /etc/apt/keyrings/docker.asc\n' "$VERSION_CODENAME" "$arch" > /etc/apt/sources.list.d/docker.sources
    chmod 0644 /etc/apt/sources.list.d/docker.sources
    apt-get update
    DEBIAN_FRONTEND=noninteractive apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  fi
  systemctl enable --now docker
  if [[ ! -e $app_dir ]]; then
    git clone --branch "$branch" --single-branch "$repo_url" "$app_dir"
  else
    [[ -d $app_dir/.git && ! -L $app_dir ]] || { echo 'Existing app directory is not an ordinary Git checkout; stopping.' >&2; exit 1; }
    [[ $(git -C "$app_dir" remote get-url origin) == "$repo_url" && $(git -C "$app_dir" branch --show-current) == "$branch" ]] || { echo 'Existing checkout has a different origin or branch; stopping.' >&2; exit 1; }
    [[ -z $(git -C "$app_dir" status --porcelain) ]] || { echo 'Existing checkout has local changes; stopping to preserve them.' >&2; exit 1; }
    git -C "$app_dir" fetch origin "$branch"
    git -C "$app_dir" merge --ff-only "origin/$branch"
  fi
fi
cd "$app_dir"
if [[ $mode == install ]]; then
  if [[ ! -f .env.deploy ]]; then node scripts/configure.mjs "$site_origin"; fi
  # Validate the existing configuration without evaluating its contents as shell code.
  node --input-type=module <<'NODE'
import {readFileSync,appendFileSync,writeFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
let raw=readFileSync('.env.deploy','utf8');
const pairs=Object.fromEntries(raw.split('\n').filter(l=>l.includes('=')&&!l.startsWith('#')).map(l=>[l.slice(0,l.indexOf('=')),l.slice(l.indexOf('=')+1)]));
if(pairs.SITE_URL!=='https://michaelfan.dev')throw Error('Existing SITE_URL differs; edit it deliberately before running this installer.');
if(!pairs.INTEGRATION_KEY){
 const line='INTEGRATION_KEY='+randomBytes(32).toString('hex');
 if(/^INTEGRATION_KEY=.*$/m.test(raw))writeFileSync('.env.deploy',raw.replace(/^INTEGRATION_KEY=.*$/m,line));
 else appendFileSync('.env.deploy','\n'+line+'\n');
}
NODE
  if [[ ! -f .env.push ]]; then node scripts/push-keys.mjs "$site_origin"; fi
  chmod 0600 .env.deploy .env.push
fi
compose=(docker compose --env-file .env.deploy)
if [[ -f .env.gate ]]; then compose+=(--env-file .env.gate); fi
if [[ -f .env.push ]]; then compose+=(--env-file .env.push); fi
if [[ -f .env.release ]]; then compose+=(--env-file .env.release); fi
if [[ $mode == install ]]; then
  echo 'Building and starting the website, Rust API and PostgreSQL. The first build can take several minutes…'
  "${compose[@]}" up -d --build --wait --wait-timeout 600 db api web
  curl -fsS --max-time 20 http://127.0.0.1:3000/api/health
  if [[ ! -f .env.gate ]]; then
    bash scripts/enable-private-releases.sh --configure-only
    compose+=(--env-file .env.gate)
  fi
  # These matching backups are local. An independent off-host copy still needs configuring.
  cat > /etc/systemd/system/in-between-backup.service <<'UNIT'
[Unit]
Description=Matching database and photo backup for The In-Between
After=docker.service
Requires=docker.service
[Service]
Type=oneshot
WorkingDirectory=/opt/in-between
ExecStart=/bin/bash /opt/in-between/scripts/backup.sh
UMask=0077
UNIT
  cat > /etc/systemd/system/in-between-backup.timer <<'UNIT'
[Unit]
Description=Daily local backup of The In-Between
[Timer]
OnCalendar=*-*-* 03:00:00 UTC
RandomizedDelaySec=900
Persistent=true
[Install]
WantedBy=timers.target
UNIT
  systemctl daemon-reload
  systemctl enable --now in-between-backup.timer
fi
if command -v ufw >/dev/null; then
  firewall_status=$(LC_ALL=C ufw status)
  if [[ $firewall_status == 'Status: active'* ]]; then
    ufw allow 80/tcp
    ufw allow 443/tcp
    ufw allow 443/udp
  fi
fi
# Enable automatic certificate issuance only when BOTH names point directly to this server.
if node --input-type=module <<'NODE'
import {resolve4} from 'node:dns/promises';
import {networkInterfaces} from 'node:os';
const local=new Set(Object.values(networkInterfaces()).flat().filter(Boolean).filter(a=>a.family==='IPv4'&&!a.internal).map(a=>a.address));
try{for(const name of ['michaelfan.dev','www.michaelfan.dev']){
 const addresses=await resolve4(name);
 if(!addresses.length||!addresses.every(a=>local.has(a)))process.exit(1);
}}catch{process.exit(1);}
NODE
then
  "${compose[@]}" --profile https up -d --no-build --wait --wait-timeout 300
  # Caddy can be running before its first certificate is issued. Curl error 35
  # is not retried by default, so include handshake failures in bounded retries.
  curl -fsS --retry 12 --retry-delay 5 --retry-all-errors --max-time 15 https://michaelfan.dev/_access/ready
  echo 'The website is running with HTTPS at https://michaelfan.dev'
else
  echo 'Application setup is complete, but domain DNS is not pointing directly to this VPS yet.'
  echo 'Set the root A record to your VPS public IPv4 and www CNAME to michaelfan.dev; remove the old website A records.'
  echo 'Then run: sudo bash /opt/in-between/scripts/bootstrap-server.sh --enable-https'
  if [[ $mode == --enable-https ]]; then exit 1; fi
fi
"${compose[@]}" ps
printf '\nPrivate Studio key: ADMIN_KEY in %s/.env.deploy (read it locally; do not paste the file into chat).\n' "$app_dir"
echo 'Nightly matching backups are local under /opt/in-between/backups; copy them and the private env files off-host.'
echo 'No existing SSH password, SSH access policy, or domain DNS records were changed by this installer.'
