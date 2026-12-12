# Private access and versioned previews

The published site, development code and test data have distinct roles. Git stores code versions as commits; the server keeps commit-tagged images and a published-release pointer. This avoids copying two source trees into the repository or letting a Git push overwrite the public site before review.

## Activate on the existing VPS

SSH from this cloud environment is currently refused before authentication. Source changes and GitHub pushes do not update the running VPS by themselves. Run a reviewed `scripts/enable-private-releases.sh` with sudo in the existing VPS terminal. The helper downloads no passwords and changes no SSH password or DNS records. It fetches the recovery branch, preserves the currently running API/frontend images as the first published release, and installs the gateway and root release worker.

When prompted for the site password, enter the same password previously chosen if you want to reuse it. The prompt does not echo it. Only a salted scrypt hash is saved in `.env.gate`, alongside a random persistent cookie-signing key. All private env files remain outside Git with owner-only permissions. Do not paste their contents into chat. There is no default or hardcoded site password in the repository.

The upgrade verifies `/api/entries` returns 401 anonymously after Caddy switches to the gateway. It preserves the existing live PostgreSQL and photo volumes. Until the upgrade completes, the old running site remains as previously configured; do not assume protection was activated by a source push alone.

The initial published frontend can retain its old layout. Open `https://michaelfan.dev/_releases` directly to reach the developer controls. Newly built frontend releases also display private-site/release controls at the bottom of the website.

## Sign-in and privacy

- The site password protects pages, photos, feeds, sitemap, worker script, app bundles and normal APIs. Login pages and a generic gateway readiness endpoint are intentionally reachable. The gateway fails closed on missing/invalid secrets or invalid release state.
- “Remember this browser” defaults to 30 days. Sessions are signed, HttpOnly, Secure on HTTPS, SameSite=Lax and scoped to the host/root path. Without that option, a browser-session cookie has a 12-hour signed lifetime. Stable secrets preserve sessions across restarts. Signing-key or password-hash changes invalidate old site cookies.
- Developer controls require the separate Studio `ADMIN_KEY`, remembered for 12 hours. Knowing the visitor password does not authorize previews, deployment or rollback. Signing out clears the site, developer and preview cookies; locking developer controls keeps ordinary site access.
- Mutating forms require the exact configured Origin, and publication has a separate review/confirmation page. Failed logins and concurrent password hashing are bounded. Browser preview selection is signed and requires valid developer access. A stale selection pauses requests until you unlock/reselect or explicitly return to published.
- Responses are private/no-store, and gateway pages are noindex. Existing pages, photographs or code previously downloaded cannot be recalled. The public GitHub repository remains readable; the gate protects the hosted website rather than making the repository private.
- Existing tool ingestion can authenticate through `/api/integrations/events` with the separate `INTEGRATION_KEY`; it always reaches the published backend. This is an authenticated automation exception, not anonymous content access. Previews have no ingestion key and no real push configuration.

Change the password deliberately with:

```sh
sudo bash /opt/in-between/scripts/enable-private-releases.sh --reset-password
```

Keep `.env.gate` in a private backup with `.env.deploy` and `.env.push`. Do not regenerate production credentials just to update application code.

## Develop, preview, publish

1. Commit and push code to `recovery/in-between` (the default development branch). Public traffic keeps using the currently published containers.
2. Open `/_releases`, unlock with your Studio key, then choose **Build latest development preview**. The server fetches the branch, builds commit-tagged API/frontend images and creates an isolated preview stack. Refresh the panel for progress. Repeated staging of an already-ready commit reuses it; an already-published HEAD needs a new Git commit before another preview is created.
3. **Preview in this browser** sets a signed selection cookie and performs a full reload. Only that unlocked browser uses the candidate stack. Other browsers stay on the published site. Return to published at any time.
4. Test the candidate. Each preview has its own PostgreSQL database and copied photos. New previews continue the latest ready development workspace; the first preview starts from live data. Sessions/subscriptions are removed from its snapshot, and real push/ingestion credentials are omitted. Studio login may need to be repeated when switching between databases, because its session token belongs to one environment.
5. Choose **Review publication**, confirm that testing is complete, then **Publish this release**. The worker takes a matching live DB/photo backup, briefly enables maintenance, and starts the selected images against the existing production database/uploads. Only after readiness passes does it move the published pointer. Live content added since preview creation is retained. Test content created in the preview is not promoted.
6. Previous images remain selectable for a reviewed **rollback**. Up to three preview stacks run by default; the oldest disposable previews are removed as newer ones are staged. Their point-in-time copies are removed; the newest preview already carries the development workspace snapshot forward. Work in the newest preview, since later edits in an older preview are not merged. An expired developer session or retired preview pauses that browser with HTTP 409; it never silently routes test writes into live content. Re-unlock/reselect, or explicitly return to published. Their code/image history stays available. The registry supports up to 100 releases and retains the latest 100 completed jobs; prune history deliberately after exporting it.

When publication succeeds, the published pointer and tested commit become the same code version. Your selected preview stays isolated until you explicitly return to published, even when its code is now published. The data environments remain separate. Later pushes produce new development commits without replacing that release. Gateway, Compose and root-worker changes are infrastructure upgrades through the setup helper; application publication updates API/frontend images, not the deployment control plane itself.

Git's `main` branch is not rewritten by the VPS; it needs normal merges if you want its history to mirror published releases.

Builds consume RAM/disk and may take several minutes. Staging requires at least 8 GiB free; preview database/photo copies and build caches consume additional space. The 8-GB VPS has headroom for a few small previews, not an unlimited fleet. Keep off-host backups: local snapshots and preview volumes share the server's failure domain. A build or publication can fail without deleting production data; review its job log rather than repeatedly submitting it.

## Database migrations and recovery

Migration differences are detected from the Git tree of `backend/migrations`. Forward publication requires explicitly acknowledging reviewed migration changes. A code-only rollback does not downgrade a database. Rollback across incompatible schemas requires a deliberate matching database/photo restore.

A failed same-schema publication attempts to restore the previous images automatically. A failed migration or interrupted publication leaves maintenance enabled rather than exposing an uncertain result. Inspect `journalctl -u in-between-releases.service` and the failed job log. Preserve current data before restoring an earlier backup.

After reviewing/restoring the database as appropriate, the root recovery command selects the previously published images and clears maintenance only after they become healthy:

```sh
cd /opt/in-between
sudo python3 scripts/releases.py recover --database-reviewed
```

The acknowledgement is an operator decision; the command does not undo migrations or restore data automatically. If the previous images cannot start against the current database, maintenance remains on. Use the matching backup/restore procedure with the intended image selection before retrying.

## Optional GitHub automation

`.github/workflows/deploy.yml` validates and builds commit-tagged images, then stages a private preview. It is disabled until repository variable `ENABLE_DEPLOYMENT=true` is set. `PREVIEW_BRANCH` defaults to `recovery/in-between`; match it to DEVELOPMENT_BRANCH in `.env.gate`. The `preview` GitHub environment uses DEPLOY_HOST, DEPLOY_USER, DEPLOY_SSH_KEY and verified DEPLOY_KNOWN_HOSTS. The server must be able to pull the GHCR packages.

The SSH command invokes `sudo -n python3 scripts/releases.py stage`. The deployment account needs the corresponding reviewed sudo permission and Docker access; do not give arbitrary unauthenticated users this capability. Worker jobs are limited to staging trusted repository commits or publishing registered releases. The unprivileged gateway never mounts the Docker socket and never runs shell commands. Root executes the trusted release manager through systemd, with a single deployment lock and restricted shared metadata/job directories. Logs redact known credential values.

The existing `deploy-images.sh` refuses direct publication when private releases are enabled. Use this workflow or the release panel; do not rebuild a published commit tag in place with `docker compose --build`.

## Make the finished site public later

Keep the gateway/release manager. Set `SITE_PRIVATE=false` in the private `.env.gate` file and recreate only the gateway:

```sh
cd /opt/in-between
sudo docker compose --env-file .env.deploy --env-file .env.push --env-file .env.gate --env-file .env.release up -d --no-build --no-deps --wait gate
```

Published content becomes public, while developer controls and private preview selection still require the publishing-key cookie. Set it back to true to restore the password gate. Missing password/hash/signing configuration still fails closed; removing secrets is not a public-mode switch.

## Validation

- Node tests cover password hashes, cookie signatures/rotation/expiry/scopes, unauthorized content/assets/APIs, remembered sessions, proxy cookie stripping/no-cache, preview isolation, CSRF, reviewed job submission, login limits and public-mode developer protection.
- Python tests cover registry validation, live-data publication commands, backup/readiness ordering, rollback/recovery behavior, migration review, job constraints, configuration isolation and log redaction.
- Chromium and Firefox exercise actual gateway sign-in, persistent cookie reuse, separate developer unlock, per-browser previews, review-before-publication, mobile layout and logout.
- A disposable Docker/PostgreSQL integration exercise stages a real snapshot, edits preview data, adds new live content after the snapshot, publishes while preserving that live content, restores the generated backup into another database to check it contains that content, and rolls back without losing it. It uses prebuilt app images to test orchestration independently from compilation.
- The separate GitHub integration workflow builds the actual runtime images before repeating that exercise. No deployment or password change on the user's VPS is claimed until its activation helper runs and the anonymous-access checks pass there.

## Developer password limits and repairing an older API

`ADMIN_KEY` accepts 8–512 characters in both Rust and the gateway. Generated defaults remain long random keys. The integration bearer key still requires 32–512 bytes; cookie-signing secrets are unchanged. Credentials live in private server env files and survive source pushes and release changes.

If an older API is already unhealthy because the saved developer password is shorter than its old 32-character minimum, update the source and run the explicit root hotfix:

```sh
cd /opt/in-between
sudo git pull --ff-only origin recovery/in-between
sudo python3 scripts/releases.py repair-auth
sudo bash scripts/enable-private-releases.sh
```

This builds and publishes the checked-out latest trusted commit as an operator hotfix, rather than staging a preview through the unhealthy API. It refuses migration differences and existing maintenance, records an immutable release, backs up live data/photos with the old API stopped, and keeps all saved credentials. Unlike normal preview-first development, this command explicitly publishes the current commit. A build can take several minutes. Do not run it for routine updates. Failed readiness leaves the existing recovery safeguards in place.

For automatic document saving, named document access and reusable themes, see [Documents, sharing and themes](AUTOSAVE-SHARING-AND-THEMES.md). Update the release worker using the activation helper before relying on preview workspace continuity.
