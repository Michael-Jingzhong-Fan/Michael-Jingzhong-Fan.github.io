# Hosting michaelfan.dev

The full application needs a Node server, Rust process and PostgreSQL. GitHub Pages cannot run these. Your domain can remain with its current provider; you do not need to transfer it or buy another domain. No hosting, DNS or public deployment has been changed by the reconstruction.

## Choice and cost

For this low-traffic personal site, use one ordinary Linux VPS, initially 2 vCPU, 4 GB RAM and 40 GB SSD, with Docker Compose and Caddy. Prefer Ubuntu Server 26.04 LTS amd64 if offered, with 24.04 LTS an acceptable fallback. Debian is also suitable; the CV value comes mainly from your implementation, automated validation/deployment and demonstrated recovery rather than the distribution’s name. There is no paid Ubuntu OS licence requirement for this setup. Browser 3D rendering needs no server GPU.

The preceding hosting investigation (28 November 2026) recorded OVH UK VPS-1 at £3.90/month excluding VAT plus its required lowest backup option at £0.31/month, approximately £5.05 including 20% UK VAT. AWS Lightsail’s listed IPv4 bundles were US$12/month for 2 GB or US$24/month for 4 GB. These are dated findings, not a live quote; check region, minimum contract, options, taxes and checkout total. Independent off-host backups cost extra. Official sources: [OVH VPS](https://www.ovhcloud.com/en-gb/vps/), [Lightsail pricing](https://aws.amazon.com/lightsail/pricing/), [AWS calculator](https://calculator.aws/), [Ubuntu lifecycle](https://ubuntu.com/about/release-cycle).

AWS EC2 is worthwhile if learning IAM, VPC, instance roles, SSM and infrastructure provisioning is itself a goal. It is not needed for traffic or Rust compatibility. The prior US$25–50/month EC2/EBS/IP/backup allowance was a planning estimate, not a quote. A cheap permanent VPS plus a separate short-lived EC2/IaC exercise provides useful CV evidence without a permanent AWS bill. No Terraform or AWS resources have been created here.

## First deployment

Allow roughly 1–2 hours once the source, server account and DNS access are ready, plus builds and DNS propagation. Use SSH-key access and follow [Docker’s official Ubuntu installation](https://docs.docker.com/engine/install/ubuntu/) for Docker Engine/Compose v2. Install Node 24 for the configuration helpers (no npm dependencies are needed just to run them). Open TCP 80/443 and optionally UDP 443; restrict SSH access. Do not publish PostgreSQL or Rust ports.

While GitHub Pages still serves the old site, keep this reconstruction on its recovery branch until the new server is ready. Deploy that branch first, then switch DNS and disable the old Pages deployment when retiring it. Merging a server application into a Pages source branch does not make Pages able to run it.

Clone the reviewed recovery commit/branch into `/opt/in-between` on the server. Preserve it on GitHub before relying on a temporary cloud workspace. From that checkout:

```sh
npm run configure -- michaelfan.dev
docker compose --env-file .env.deploy up -d --build --wait
docker compose --env-file .env.deploy ps
```

`.env.deploy` contains fresh credentials and must remain private. Save ADMIN_KEY in a password manager; it signs into `/studio`. The web service initially listens only on the server’s loopback port 3000. You can inspect `/api/health` over SSH. Build images in GitHub Actions later to avoid Rust build memory usage on the server.

The recorded DNS state was GitHub Pages root A records `185.199.108.153`, `.109.153`, `.110.153`, `.111.153` and `www` CNAME `michael-jingzhong-fan.github.io`. Nameservers were `ns-cloud-d1` through `ns-cloud-d4.googledomains.com`; that does not identify your current registrar UI. Recheck the current records before editing. Once services are healthy:

| Name | Type  | Value                                               |
| ---- | ----- | --------------------------------------------------- |
| @    | A     | Your server’s public IPv4 (Elastic IP if using EC2) |
| www  | CNAME | michaelfan.dev                                      |

Replace the four website A records and old www CNAME; leave mail/MX/TXT and unrelated records intact. Add AAAA only if you have configured/tested IPv6. Use a 300-second TTL during migration if supported. Enable Caddy once both domain names reach the server:

```sh
docker compose --env-file .env.deploy --profile https up -d --wait
```

`deploy/Caddyfile` serves the root and redirects www to `https://michaelfan.dev`. Caddy requests/renews public certificates automatically; no separate certificate purchase. `.dev` requires HTTPS in modern browsers. Verify the homepage, `/api/health`, an article, Studio login, a photo upload, a published memory, the palace and www redirect. Set up backups before keeping irreplaceable records. `SEED_CONTENT=false` skips sample insertion on a new database; existing sample items can be deleted in Studio.

## Optional configuration

- Set `INTEGRATION_KEY` to a separate random key (32–512 characters) in `.env.deploy`, then recreate the API to enable tool ingestion. Never embed it in browser code or public repository files.
- [Web Push](NOTIFICATIONS.md) uses `.env.push`. Include `--env-file .env.push` on every Compose operation that recreates containers. Backup/deploy scripts pick it up automatically.
- `.env.release` selects prebuilt image tags and is also automatically picked up by backup/restore/deploy scripts. Ordinary manual commands need that env file too if using release images.
- `SITE_URL` must exactly match the browser’s public origin; it controls cookies and CSRF checks. Keep build-time and runtime SITE_URL consistent because static SEO metadata is generated during build. Rebuild the web image when changing domains.
- `docker compose logs --tail=100 api web caddy` and `/api/health` help diagnose failures. Logs must not contain credentials. This is a single-host installation: the database, local uploads and process-local login limiter are not designed as a multi-region cluster.

## Backups and restoration

```sh
npm run backup
```

The helper briefly stops active writers, creates matching `backups/TIMESTAMP.dump` (custom PostgreSQL format) and `TIMESTAMP-uploads.tar.gz`, then restarts those writers even if backup fails. Files are private. Copy **both** off-host and back up `.env.deploy`/`.env.push` in a private secret store. Browser-local workshop and reading data need their separate browser exports. Provider snapshots alone do not prove application recovery.

To restore, configure a separate server/project first, build or pull compatible API images, and copy the matching backup pair. The following explicitly replaces that target project’s database and uploads; make a pre-restore backup if it contains anything you need:

```sh
bash scripts/restore.sh backups/TIMESTAMP.dump backups/TIMESTAMP-uploads.tar.gz --replace
```

It keeps writers stopped if restoration fails, to avoid exposing a partial result. Never mix timestamps. Verify a known record and the exact uploaded image after restoration. This reconstruction starts from a fresh migration history; inspect/migrate any unknown prior production schema separately rather than overwriting it blindly.

## Automatic GitHub releases

Validation runs on pull requests and main/recovery branch pushes. Optional `.github/workflows/deploy.yml` is disabled until repository variable `ENABLE_DEPLOYMENT=true` is set. It runs full validation, builds commit-tagged API/web images in GHCR, then deploys over pinned-host-key SSH. It does not require GitHub Pages. No deployment has been run here.

1. Complete the first manual deployment. Keep a trusted application checkout at `/opt/in-between`; the deploy script uses its Compose/Caddy files. Review and update those files on the server when infrastructure changes.
2. Create a GitHub `production` environment and configure approval rules if desired. Set secrets `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS` (verify the real SSH host fingerprint out of band). The user needs Docker access, which is privileged access to that server. Keep this key limited to the intended deployment account.
3. Make the two GHCR packages public, or privately authenticate the server to GHCR with a read-packages credential; the workflow’s build token does not automatically authenticate the server. Never commit a registry credential.
4. Enable the repository variable, then use workflow_dispatch or push reviewed changes to main. Validation gates release. Images are tagged with the Git commit; the server writes only image selection to `.env.release`, preserving credentials and volumes. Caddy uses HTTPS, so configure real domain DNS before enabling this workflow.
5. Take a matching backup before schema-changing releases. `.env.release.previous` records the preceding image selection. Rolling back images is safe only when migrations remain compatible; restore the pre-release database/upload pair when necessary. The script reports failure rather than claiming a successful deploy when health checks fail. There is brief single-host downtime; this is not a zero-downtime release system.

Cloud development preview and public hosting are separate. This environment provides local processes and browser tests, but no user-visible preview URL was available during recovery; no preview link or compatibility with a separate “Sites” publishing product is claimed. Container builds behind a corporate TLS proxy may use optional BuildKit secret `build_ca`; do not disable certificate verification.

## One-command Ubuntu VPS installer

`scripts/bootstrap-server.sh` automates the first deployment on the intended Ubuntu 24.04/26.04 VPS. It installs prerequisites and Docker from its signed official repository, clones `recovery/in-between` into `/opt/in-between`, creates private production/VAPID/integration keys without printing them, builds/starts the application, checks readiness and configures daily local matching backups. It preserves existing credentials and refuses unexpected or modified checkouts. It requires root via sudo. The host Node package is used only for configuration helpers; the frontend runtime remains Node 24 inside Docker.

The installer opens HTTP/HTTPS rules only if UFW is already active, preserving SSH policy. It enables Caddy only when both domain names resolve directly to the server. It does not change DNS, transfer a domain, set up off-host backup storage, or configure GitHub deployment secrets. On networks with other firewalls, inbound 80/443 must also be allowed there. Daily backup scheduling uses UTC and briefly stops writers. Provider backups and snapshots do not replace an independent off-host copy.

Run a reviewed copy with `sudo bash scripts/bootstrap-server.sh`. After changing DNS, run `sudo bash /opt/in-between/scripts/bootstrap-server.sh --enable-https`. Check failure output before rerunning. Shell syntax/help/invalid-argument checks were performed during preparation; a full installation on your new VPS remains to be verified there.
