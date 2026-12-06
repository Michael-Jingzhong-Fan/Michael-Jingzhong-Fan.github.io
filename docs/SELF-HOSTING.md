# Websites and the builder as documents

The public website and the four core builder surfaces now use the same `SiteDefinition` component graph, template resolution, pinned reusable components and theme contract. The visual editor edits its own interface document using its normal canvas, inspector, history and save behavior.

This is self-hosting at the document and component level. React, Puck, Next.js and Rust remain the implementation kernel. A functional panel encapsulates its commands, permissions, state and accessibility; authors compose those panels rather than reconstructing their internals from individual buttons. It does not generate or evaluate arbitrary React, Rust, HTML or scripts.

## Try it

1. Sign in as the owner at `/studio`. Open **Workspace tools → Builder interface** (or `/studio/interface`).
2. Choose **Edit builder interface**. The page selector contains Documents home, Pages and settings, Visual editor, and Entry workspace. Existing functional panels are named in Structure view.
3. In **Page shape**, try **Panels on the right** or **Compact commands**. You can select existing panels, edit their labels, add simple guidance, and use the usual reuse tools. The visual editor page contains an inner frame for its component dock, page and properties. Its panels remain functional components.
4. **Save draft** stays in the editor. **Try & activate** leads to a separate review surface. **Try saved interface** opens a private trial in a new tab; the trial follows navigation in that tab. Expand its small trial badge for recovery or return to the active interface.
5. After testing, choose **Activate saved interface** and confirm. Other workspace tabs adopt it on reload; they are not forcibly remounted while someone is editing.

Trying an unsaved design is intentionally unavailable: a trial always identifies an immutable saved revision. Draft saving, interface activation, website publication and code release each retain their distinct data contract and use explicit task-specific labels.

## Public website

`backend/default-site.json` is a normal schema-2 site document. Its journal, keepsake cabinet, dashboard and palace use registered functional components alongside ordinary headings, writing, links and layouts. The old hard-coded native page implementations have been removed.

Existing native-page blocks are expanded deterministically when read, retaining their root identity and custom surrounding content. Immutable history and pinned component versions are preserved. Legacy blocks inside pinned reusable components use the same expansion at render time. Saving records the expanded graph through the ordinary revision API.

The main document exposes **Journal entry** and **Keepsake detail** as editable reusable templates. Detail routes bind each entry's title, summary, body and identity to those templates. Artwork, save/read tools and searchable feeds reuse the existing content components; server rendering retains content before hydration. Template navigation/footer choices also apply to detail routes.

## Private interface lifecycle

`lib/studio-interface.json` is the bootstrap document. `lib/studio-kernel.json` declares the required frames and functional panel names; `lib/capabilities.json` registers their canonical kinds. TypeScript and Rust enforce the same activation fixtures.

The live interface is stored as private `site_projects`/`site_versions` data under `studio-interface`. Migration 0031 adds a separate active/previous interface pointer. It never populates public website publication fields. The document is excluded from the normal library and website list, and its drafts/history require owner access. Signed-in collaborators receive only the active definition; selecting a private trial revision requires the owner.

Saving an incomplete arrangement is allowed. Trying or activating it requires every essential panel exactly once, in its proper workspace, available at all screen sizes. Recursive frames and unsupported application components are rejected. Templates and linked components are expanded before those checks, including device-visibility overrides. Revision guards prevent concurrent activation/reset from silently overwriting another operation. The normal history retention keeps active and previous snapshots even when they fall outside the latest 50 saves.

Only the revision number is retained in per-tab session storage. Interface data is fetched with authentication and no-store semantics; neither credentials nor the private definition are stored in browser persistence. Activation does not change website writing, uploaded media, application records or code releases.

## Recovery and the kernel boundary

`/studio/recovery` always uses the bundled interface. It can restore the previous active interface or reset the draft to the bundled design without activating it or deleting revision history. Editing `studio-interface` itself also uses built-in chrome, and the canvas displays schematic panels rather than recursively mounting another live builder inside itself.

The recovery manager, authentication, API permissions and functional panel controllers remain coded kernel services. The document defines the core interface composition and supported arrangements; it cannot invent new backend behavior or arbitrary window geometries. New functionality is implemented once as a component/controller and then becomes available to both ordinary websites and the builder where appropriate.

No extra provider or server credential is required. Deploy the code through the existing private code-release workflow; the API applies migration 0031 and seeds the interface only if absent. Existing custom interface drafts and active versions are preserved on restart.

## Usability checks in this pass

The dedicated Documents library, fixed editor commands, contextual properties, separate Layout/Content/Review stages, native text undo, page/component shortcuts and in-place saving remain the everyday interface. Self-editing adds an advanced owner tool rather than another routine creation path. Structure view retains functional panel names, empty dock categories are hidden, interface review says **Try & activate**, and its review stage retains an explicit save action. A compact trial badge discloses recovery controls without covering a large part of a mobile workspace. The interface manager keeps its navigation visible and omits duplicate global navigation.

The dock has one Components destination and an optional saved-design toggle. The interface designer uses workspace-specific guidance and offers side-panel arrangements only on surfaces that have side panels. Compact Documents layouts actually reduce the command area while retaining the mobile search and navigation rows. Public content widgets use neutral grouping containers around their meaningful sections, keeping reading-shelf and notification regions distinct. Website and workspace themes share one variable resolver; workspace roots apply their saved foreground/background directly.

The relevant automated checks are in `tests/self-hosting.test.ts`, `tests/self-hosting.spec.ts`, `tests/fixtures/interface-contracts.json` and the Rust interface/API tests. Browser regression coverage includes the library, responsive editing, selection while scrolling, drag-only navigation docks, native undo, snapshot saving, example applications and page/stage transitions. Results and limits are recorded in [validation](VALIDATION.md).
