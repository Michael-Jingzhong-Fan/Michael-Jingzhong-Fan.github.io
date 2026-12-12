# Documents that can become websites

> **Workflow update, 12 December 2026.** [Documents, sharing and themes](AUTOSAVE-SHARING-AND-THEMES.md) supersedes the historical save and publication steps below. Open Documents at `/`. Pages, Layout and Content save automatically. Use Share to manage who can see or edit saved changes.

Open **Documents** at `/studio`. Choose **New → Blank note** to write immediately, or **New → Website or template** to start with a layout. **File → New document** remains available inside the document organiser. A document can begin as a private note and later acquire more pages, menus and application sections. It uses the same saved website definition throughout; there is no separate conversion or code generation step to run.

## Finding and organising work

The library opens documents directly in their last page and editing mode. Search by name, description or folder; use Recent, Starred, Archived, folders, list/grid view and sorting to organise work. Search spans the active library, or the archive when searching Archived. Names, page counts and private/published/changed status remain visible. Stars, folders, archive and recent locations belong to each signed-in principal and survive signing out; only the display preference is browser-local.

A document's **…** menu contains Rename, Make a copy, Merge, Move to folder and Archive. Archive hides a document from your own main library; it does not delete, unpublish or change other collaborators' organisation. An Undo action restores it. Return to **← Documents** from every editor. Click the filename to rename the local draft, then save. Document names and page headings are distinct.

## Authoring and publication

The workshop has four destinations, with a consistent task heading:

1. **Pages:** select, duplicate, name and organise pages. The outline shows names and nesting; **Show page details** reveals addresses. Larger documents also have page search. The parent selector moves a page and its descendants together.
2. **Design canvas:** choose the frame/menu/layout first, then drag components into its regions. **Structure** hides writing and live widgets behind labelled regions; **Content** shows the real appearance and enables direct text editing. This display preference is local to the browser.
3. **Content:** edit writing, images, links and media without the component dock or layout controls. A selected application component links to its own entry editor. Content mode does not allow structural deletion, dragging or component duplication.
4. **Review & publish:** inspect the saved preview, save pending workshop changes, and explicitly publish the saved revision. A private save never publishes. Editors can save and preview; only owners can publish.

Pages also offers **Hierarchy / Memory palace** views of the same saved page pool. The palace places page excerpts and pictures into rooms and can edit their real parent relationships and page links. Its presentation choices reuse ordinary page embeds, including selecting a representative component. See the [spatial website guide](SPATIAL-WEBSITE-WORKFLOW.md) for placement, saved interactive previews and publication boundaries.

**Save draft** (Ctrl/Command+S) saves privately without leaving the editor or resetting typing history, focus or scrolling. Choose **Content** or **Review & publish** separately when you want to change tasks. A failed save retains the editor and its changes; writing entered while a save is pending remains unsaved until the next save. New notes open directly in Content; designing a custom layout is optional. **More actions → Close page editor** returns to Pages and retains local draft changes.

Review now includes **What visitors will see**: source visibility, saved entries, editable drafts and separate keepsake-palace layout changes. Review entry drafts there without switching writing surfaces. Existing public entries are explicitly identified as already public. An entry's **Copy to another format** preserves the original and stages an independent private copy. **Reuse this design** is the normal route to page copies; reusable-section/template choices are secondary. The [coherence guide](COHERENCE-REVIEW.md) follows this complete journey and documents its boundaries.

Published pages show signed-in owners **Edit content** and **Edit layout**. Edit content opens only the simpler content editor. **More actions → Full page editor** deliberately combines structural and content controls for advanced work. Reusable template/component authoring also retains full controls. No additional tool-switching mode is needed for ordinary selection and drag handles.

## File operations

**File** contains New document, Make a copy, Merge another document, and Review & publish. Review & publish opens the review destination; it does not silently publish. Copy/merge operate on saved documents, so save current changes before starting either operation.

- **New document:** choose simple writing or an existing specialised starting format. Name it, write immediately, then design or publish later. The generated address is available under a secondary disclosure.
- **Make a copy:** creates an independent private document with its authored entries, saved project files, uploaded media and transferable palace placements. It has fresh resource/record identities. Pages retain their document-scoped identities and links within the new document. Saved data is copied; unsaved editor buffers are not.
- **Merge another document:** choose a source and a folder, review the incoming pages and source counts, then add them to the destination draft. The original source and existing destination pages are preserved. The source homepage becomes `/folder`; its other pages and collection routes live beneath that folder. Afterwards, Pages controls their hierarchy and menus.

A merge keeps the destination's theme. Explicit page layouts and custom menus travel with the imported pages. Internal destinations, local Markdown links, reusable section dependencies, resource references and nested actions are remapped to their new identities. External URLs retain their original destinations. New entry sources start workspace-private and must be deliberately published through their normal controls.

Neither operation copies memberships, sessions, private conversations, personal activity, notification subscriptions or mailing audiences. Mailing components are disconnected from their original audience. Copied meeting components receive new room names. This is an authored-content transfer, not a complete server backup.

The merge API locks the destination and checks its exact revision. Pages, source definitions, records, record links, palace placements and history are committed in one transaction. A stale revision or invalid attachment rolls back the database operation. Uploaded assets are prepared separately and can remain unattached after a failed transfer, as with ordinary uploads. Publication remains unchanged throughout.

## Reusing a page's format

Duplicating a page copies its writing and nested components, assigns fresh component identities and automatically links its formatting to the original. Multiple base pages and chains of derived pages are supported. A legacy template's sections are materialised into the copy so its content can be edited independently.

Normal **Edit layout** opens the family's base layout. **Customise this page only** edits the selected page instead and remembers its changed components as local exceptions. Content edits never trigger shared-format changes.

When saving a base layout change, **Update matching pages?** lists affected pages. The initial choice updates their matching components while preserving existing text, images and entry bindings. Expand a page to choose individual components, or use the bulk choices for all affected pages.

- Declining a component records an exception for that component. Later changes to it no longer prompt that page; a different component can still prompt.
- **Don’t ask again for this page** severs its parent link entirely. It becomes its own base, and pages already following it can continue to do so.
- Right-click a page and open its shared-layout options to inspect its family, edit the base, choose another base, detach it, or reconnect matching components. Reconnecting preserves local content and local extra sections; it does not discard everything that differs from the base.

Changes are planned down the graph before saving. Review identities are deterministic, so revisiting a choice does not invalidate choices made for descendants. Kept local components survive removal of their former container. Cycles and ambiguous component mappings are rejected by both TypeScript and Rust validators.

Live shared-draft saving pauses for changes that require this review and points to **Save site draft**. It cannot silently bypass the choices after a design is returned to the workshop.

The stored contract is an optional `page.formatLink = {parentId, map, fragments}` plus materialised page blocks. `map` relates source component IDs to local IDs; `fragments` stores source IDs or `@frame` for local exceptions. The client compiler produces the reviewed complete snapshot. The server validates its contracts and saves it with revision protection; it does not independently propagate formats after arbitrary raw API edits. Imports or other API clients must submit the intended complete snapshots too.

## Selection, copying and links

The page outline supports right-click Duplicate and page options, Ctrl/Cmd+C/V, Ctrl/Cmd+D and Delete/Backspace. Deleting a page requires confirmation; the homepage cannot be deleted. Page copying stays within a document; use File → Merge to bring entry sources across documents.

Design and the full editor support component copy/paste, duplication and deletion when focus is outside a text field. Copying includes nested content and remaps internal component action targets. Pasting into a selected container nests the copy; otherwise it goes after the selected component. Undo/Redo remain available. Content mode leaves ordinary text clipboard and deletion behaviour intact.

Button/link configuration includes a page picker. It stores the page identity, so changing its address keeps the link valid. Renaming or moving a parent updates descendant paths, navigation and known local links. Deleting a target disconnects stable page destinations and menu entries. Arbitrary prose URLs to deleted pages still need editorial review.

## Bounds and deployment

Shared TypeScript/Rust limits live in `lib/builder-limits.json`: 200 pages per document, 100 documents per workspace, and a 900 KB structured document. Existing component nesting, child-count and dependency bounds still apply. Content transfer supports at most 30 entry sources per site, 100 records per exported source, 8 MiB of packaged media and a 4 MiB structured kit request; use database/upload backups for larger complete copies.

Migration `0025_document_formats.sql` records the new strict JSON-client compatibility boundary without rewriting existing documents. Older images reject the new optional fields. Use the release manager's reviewed migration publication and matching backup; an image-only rollback after saving these fields is insufficient.

Code-release publication and document publication remain separate. Build the latest `recovery/in-between` private preview in `/_releases`, select **Preview in this browser**, then open `/studio/sites`. Its database is isolated. No live content is promoted from a code preview automatically.

## Verification

`document-workflow.spec.ts` exercises the two editors, owner entry points, mobile layout, shared-format review and component clipboard. `document-files.spec.ts` covers new notes, private duplication, reviewed merging and page clipboard/deletion. Pure tests cover graph propagation, stable review identities, exceptions, link/path rewriting, custom menus and transfer remapping. Rust API tests exercise strict graph/link validation, additive merges, revision conflicts, rollback and publication isolation.
