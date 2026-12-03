# Sharing and editing together

The workspace supports **both reusable template sharing and invited collaborators**. It remains one trusted workspace containing a family of sites, rather than a public multi-tenant hosting service.

## Accounts and permissions

Open `/studio/account`. An owner signed in with the existing Studio publishing key can create a named owner account or generate a one-use editor/viewer invitation. Send the invitation link yourself; the application does not send invitation emails. Invitations expire after seven days. The invitee chooses a username, display name and password. There is no open public registration.

| Role   | Site workshop                                                                | Publication and administration                                     | Personal content/integrations                                          |
| ------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| Owner  | Create, read, edit and restore                                               | Publish/unpublish/delete sites; invite, disable and change members | Existing personal Studio, private inbox and owner notification consent |
| Editor | Read all workspace sites; edit/restore shared drafts and upload shared media | Cannot publish or manage members/sites                             | Cannot read private owner APIs or unshared owner media                 |
| Viewer | Read shared drafts, previews, source and history                             | Cannot edit, upload, publish or manage members                     | Cannot read private owner APIs or unshared owner media                 |

All invited members can access all workspace site drafts and site-scoped media. Invite only trusted collaborators; per-site memberships are a future extension. The external site password gate still applies. Share the ordinary site-access password with invitees while the website is private. Named accounts do not grant access to `/_releases`: code preview/deployment controls retain their separate developer credential.

Passwords are stored as salted Argon2id hashes. Session tokens are opaque, stored hashed, and sent in HttpOnly/SameSite cookies (Secure on HTTPS). Remembered accounts last up to 30 days; non-remembered sessions expire after 12 hours. Each account has at most eight sessions. Changing a named password keeps the current session, revokes other sessions and clears private push consent. Disabling an account or changing its role revokes its sessions, presence, private notification consent and queued private alerts. It must sign in again under its current role. The legacy `ADMIN_KEY` remains a separate owner recovery/deployment credential in private server settings; account passwords do not change it or the outer site password.

## Shared drafts

In `/studio/sites`, **Live shared drafts** is enabled initially for editors and optional for owners. Valid edits save after a 1.2-second pause. Presence and newer saved drafts poll every two seconds while the tab is visible. Other saved changes load automatically only when there are no unsaved edits, unapplied source changes or open visual canvas.

The client sends bounded property patches with previous values and stable region/array guards. Rust locks the site row, checks those guards, applies all operations atomically, validates the resulting complete document and records a new revision with its author. Independent fields merge even if their base revisions differ. Overlapping changes or moved regions return 409, disable automatic saving and **keep the local draft**. Download the local draft, reload the saved version and reconcile deliberately. Changing array structure is conservative: simultaneous edits in the affected region can conflict. This is property-level collaboration, not character-by-character CRDT text editing or live shared mouse cursors.

Automatic saving pauses when a format change affects linked pages. **Save site draft** then opens the shared-layout review before any affected-page update is stored. Local component exceptions are included in automatic saves that do not require that review.

Manual saves still require the exact current revision. Only an owner can publish a saved revision, with confirmation. Editing or restoring never publishes. The canvas is a local editing session until Design's **Save & add content** or Content's **Save & review** persists it, or **More actions → Keep changes in workshop** transfers it to the unsaved workshop draft; live saving can then save that draft. Other collaborators do not see intermediate drag movements. If the source/canvas has been open while others edit, apply and reconcile against the newer shared draft before publication. File copying/merging is owner-only and never copies memberships; see [Document workflows](DOCUMENT-WORKFLOW.md).

## Template sharing

Use **Templates → Export template preset / Import template preset** for versioned `in-between-template` JSON packs. Packs contain the template's composition and modules, without collection posts. Import assigns a fresh template ID. Media references and collection bindings must be present or reconfigured in the receiving site. Review a pack before saving/publishing it. Whole-site source import/export is also supported, with the same strict document validation and separate media backups.

New executable modules remain reviewed application code. Community packs cannot execute arbitrary JavaScript or insert arbitrary HTML/CSS. There is no hosted marketplace or automatic plugin installation service.

## Media privacy and recovery

Editor uploads must specify the current `?site=<id>`; the shared upload helpers do this from both editors. Unscoped personal Studio uploads stay owner-only until published or explicitly attached by an owner to a site draft. An editor cannot expose a private owner upload by guessing its UUID and inserting a reference. Shared draft uploads remain inaccessible anonymously. Publishing authorizes only references in the published snapshot. Disabling a collaborator removes its private access immediately. Published assets stay public to visitors who pass the external site gate.

Accounts, password hashes, invitations, site revisions and scoped asset metadata are database data, covered by matching database/upload backups. The release manager clones them into isolated code previews but deletes sessions and subscriptions there. Production content/account changes made after cloning are preserved when code is published; preview data is never promoted automatically. After activating the code release, use the **published code environment** for real accounts and content.

## API contract

- `GET /api/accounts/me`: `{id: UUID|null, name, role}`; null identifies the legacy owner-key session.
- `POST /api/accounts/login`: `{username, password, remember}`. `POST /join`: `{username, displayName, password, invite}`. `POST /owner`: owner-only named account creation. `POST /logout` revokes the current app session.
- `POST /api/accounts/password`: `{oldPassword, newPassword}` for a named account.
- `GET /api/admin/team`; `POST /team/invites`: `{role: editor|viewer}`; `POST /team/:id`: `{role: owner|editor|viewer, active}`. An account cannot change its own role/access.
- `GET /api/admin/sites/:id/collaboration?revision=N`: current revision, `record` or null when unchanged, and recent peers. `POST /presence`: `{label}`.
- `POST /api/admin/sites/:id/collaboration`: `{revision, edits}`. Each edit has `{path, before, after, existed, remove, guards}`; guards check array length and region identity. See `lib/collaboration.ts` for the typed client contract. Up to 200 edits; full replacements use the existing revision-checked PUT.

Mutations require the configured same-origin header and the relevant app session. Permission checks run on the server; disabled controls are a convenience. Limits: 100 named accounts, 100 outstanding invitations, bounded Argon2 concurrency and sign-in rate, 30-second presence freshness. This is sized for a small community rather than a large public identity service.

For the current task headings, structure display and save/review flow, see [Builder guidance](BUILDER-GUIDANCE.md).
