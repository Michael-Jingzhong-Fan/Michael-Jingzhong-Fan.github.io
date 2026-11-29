# Recovery record — 29 November 2026

The restored environment contained only the original static portfolio at bfe56d4. The Next.js/Rust work previously created in this conversation was not on remote main, in local Git objects, saved archives, Docker images, or build cache. Cloud setup instructions survived. This branch reconstructs the application from the preserved requirements and implementation details; it is not a byte-for-byte recovery.

Target: Next.js/React/TypeScript, Rust/Axum, PostgreSQL, black/rose gold responsive design, journal and keepsakes, owner Studio, uploaded images, navigable WebGL palace, reading shelf, browser-local workshop, generic private integration inbox, opt-in VAPID Web Push, and single-host Docker/Caddy deployment.

Recovery checkpoints are committed locally. A source ZIP and a Git bundle will also be produced. Local files and local commits alone are not a durable external backup: save the artifacts or push this reviewed branch to GitHub. Never commit production credentials, database files, or uploaded media.

Validation results and remaining limitations are recorded in README.md when checks finish. No earlier test results are claimed for this reconstructed source.

The completed reconstruction includes a per-requirement [inventory](RECOVERY-CHECKLIST.md), [validation evidence](VALIDATION.md) and [hosting runbook](HOSTING.md). A fresh source ZIP and complete recovery-branch Git bundle are delivered outside the checkout as `the-in-between-recovered-source.zip` and `the-in-between-recovery.bundle`. Neither includes live environment files, database contents or uploads.

To restore the branch with history from the bundle:

```sh
git clone --branch recovery/in-between /path/to/the-in-between-recovery.bundle the-in-between
cd the-in-between
```

The ZIP is a clean source snapshot. Keep secrets and data in separate private backups. Nothing has been deployed or pushed to GitHub by this reconstruction.
