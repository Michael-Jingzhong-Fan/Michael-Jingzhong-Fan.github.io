# Documents, sharing and themes

The home page is now Documents. `/studio` remains a compatible entry point. The database retains the application documents `main` and `studio-interface` outside the ordinary file browser. From **Start with a template**, choose **Personal homepage** to make an independent copy with sample pages for the homepage, journal, keepsakes and palace. It opens directly in Content.

[Selection and version history](HIERARCHY-AND-VERSION-HISTORY.md) adds grouped automatic versions, a read-only preview and restoration that creates a new group only when editing resumes.

## Everyday workflow

1. Create or open a document, arrange its pages/layout and write its content.
2. The page canvas and document properties save after a short pause. **All changes saved** means the server acknowledged the content. The editor keeps typing history and any newer edits while a save is in flight. The Documents button requests an immediate save on return. Failed saves show recovery options and the canvas retries when connectivity returns. Wait for the saved indicator before closing the tab.
3. Use **Share** instead of a separate publication stage. New documents are **Restricted**. Add an existing account username as **Viewer** or **Editor**, change its permission or remove access. Account creation/invitation stays in Accounts. Workspace owners retain administrator access.
4. Send the document's `/sites/{id}/` link. Authorised signed-in readers see the latest saved content. **Anyone with the link — Viewer** is an explicit owner choice, with confirmation. Saving alone never enables public access. Public documents reflect subsequent saves automatically. Restricting access removes anonymous access again. Global search and the public sitemap omit link-shared documents from discovery by strangers. A reader who already has the link can search inside the document.

A Viewer cannot change the document's pages, design or content. Interactive applications embedded in a page retain their own participation policies (for example a permitted comment or personal response); granting document access does not replace those application rules. Editors cannot change sharing settings. If two editors change the same document, the revision check prevents a silent overwrite. The editor does not merge simultaneous keystrokes. Save a recovery copy of your changes before reloading a conflicting revision. The builder's own interface still uses its separate save/try/activate and recovery workflow.

The existing outer site password/developer release gate is unchanged. Document sharing does not bypass that gate. Global journal entry drafts and application-specific forms retain their own submission/visibility rules; automatic document saving does not publish independent entry drafts.

## Appearance

Choose a built-in Rose gold, Paper or Night garden theme, or a saved theme, in the document's Themes controls. Workspace owners can open **Themes** from Documents to author a reusable design. Document editors can apply the built-in themes and customise document colours. The separate workshop offers a live preview, global colours/font and optional page/header/footer/section/text/button/image treatments. Select a part in the preview or the Part menu, then choose a colour or upload an image. The default button label adapts to light and dark backgrounds. Unset treatments keep component defaults.

Applying a theme copies its appearance into the document, preserving navigation position, footer layout, motion preferences, page hierarchy and writing. Editing the saved theme later does not silently change other documents. Workspace owners share the saved theme library, including when switching between recovery login and a named owner account. Theme records use optimistic revisions and persist in PostgreSQL. Existing theme pack export/import remains supported.

Docks slide and fade briefly. Departing controls become inert while the canvas changes size once. A successful drop gets a brief outline glow without moving the component's geometry. Reduced-motion preferences disable these effects.

## Storage and code releases

Documents, access grants, themes and revisions are database data, independent of Git commits. Ordinary application deployments reuse the existing database/upload volumes. Backups include the new tables.

The release worker previously made every development preview from live data. That left documents authored in an earlier preview out of its successor. A new preview now copies the **latest ready development workspace**, including its documents, themes, accounts and uploads. Only the first preview copies live data. A missing prior workspace or incompatible code ancestry fails staging instead of silently resetting the workspace. Work in the newest preview; each older preview remains a separate point-in-time copy. Edits made in an older preview after that snapshot stay there.

Live and development remain separate. Publishing code preserves live data. To transfer content from a development preview, use a deliberate export and import while that preview is still available. Saved live documents survive deployment, and saved development documents continue into the next development preview. Existing deleted preview volumes cannot be reconstructed by this change.

Because this includes release-worker and gateway text changes, update the VPS control plane **before building the next preview**:

```sh
sudo bash /opt/in-between/scripts/enable-private-releases.sh
```

Then build the latest development preview in `/_releases`. Migration `0034_document_sharing.sql` adds access grants and reusable themes. The migration preserves existing visibility. Previously published documents serve their last public snapshot until the next edit is saved. Check for unfinished work in those documents before editing, or choose **Share → Restricted** first. No credential regeneration is needed. Review the migration when publishing the application release. Neither that helper nor a Git push publishes the new application code by itself.

## Implementation boundaries

- `document_access.rs` owns document ACLs and scoped middleware. Document DTOs remain independent of membership.
- `site_builder.rs` owns validation, optimistic persistence and safe visible snapshots. Unused designs and independent draft entries stay out of the readable view.
- Private assets follow authorised document references; public reachability checks exclude restricted documents.
- `theme-library.ts`, `siteThemeSchema` and the Rust theme contract define the portable treatments. Renderer variables and conditional CSS apply only configured overrides.
- The autosave acknowledgement records the actual submitted canvas revision while keeping newer local edits and recovery copies intact.

## Design and correctness review

The review covered document writes, discovery, page rendering, media access, file operations, account roles, theme contracts and release storage.

- Sharing lives outside the document definition. Copying or importing a document cannot carry an access grant into its new copy. Named readers and editors use the same backend permission checks throughout the library, editor and saved page.
- Ordinary saves, merges and collaborative patches use one transaction helper for history and the visible revision. The canvas consistently represents an absent logo, and the editor skips requests that do not change the saved document. Changing tasks does not create an unnecessary revision.
- Page and record search start from the same permitted document set. Media access follows actual references in authorised content. Changing a document to Restricted removes anonymous access to its attached theme images as well.
- Site rendering and reusable themes share a typed theme contract. Partial treatments inherit defaults. Palette changes also update muted text, borders, button contrast and native control appearance.
- The library labels invited users as Editor or View only. Saved previews and source settings explain the current sharing workflow. Choosing a palette for a newly named theme does not ask to discard a name that the palette will preserve.
- The release worker preserves a newly registered workspace if pruning an older preview fails. Its registry-image path keeps the source workspace identity separate from image references.

The visual checks used Chromium and Firefox on Linux with emulated desktop and mobile viewports. Concurrent writing uses revision conflict detection. Live simultaneous keystroke merging remains outside this implementation.
