# Reconstruction validation

This file records checks against the reconstructed source, not test counts from the lost application. Final checks are in progress; results will be updated before handoff.

- Rust unit/integration checks: fresh PostgreSQL databases; no live push sends.
- TypeScript contract tests: seed compatibility, read/write boundaries, unsafe URLs, durable focus completion, Unicode export round trips, notification targets and service-worker confinement.
- Chromium: public routes, editing, workshop, private inbox, notification opt-in, mobile layouts, 3D and automated accessibility.
- Firefox: shared functional browser paths, with headless permission limitations explicitly skipped.
- Production Next build, standalone assets and Rust executable.
- Container image builds, Compose health and consistent backup/restore.

Automated accessibility checks cover serious/critical WCAG A/AA findings and do not replace manual assistive-technology testing. A real HTTPS provider notification round trip, real mobile GPU/browser behavior, DNS/certificate issuance, GitHub-hosted CI and remote SSH deployment require the corresponding live environment and are not claimed by local tests.
