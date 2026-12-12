# Documents, editing and publishing: usability review

> **Workflow update, 12 December 2026.** [Documents, sharing and themes](AUTOSAVE-SHARING-AND-THEMES.md) supersedes the historical save and publication steps below. Open Documents at `/`. Pages, Layout and Content save automatically. Use Share to manage who can see or edit saved changes.

Reviewed 5 December 2026. This pass follows finding work, creating a note, editing a page, arranging a website, maintaining entries, reusing designs and publishing. It uses actual local browser screenshots and the existing Rust-backed journeys, alongside code and contract inspection. It does not assume that the live VPS already serves these changes.

The [6 December follow-up](WORKFLOW-CONTEXT-UX.md) covers preserved library context, browser-history protection, named page creation, quieter mobile tools, compact publication review and immutable page-link updates.

## What the review found and changed

| Problem                                                                                    | Effect on the user                                                                                                | Change                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Studio began with a large task chooser, followed by website cards                          | On mobile, saved work started several screens below the initial view; there was no useful file-library experience | `/studio` is now a full viewport Documents library, with a fixed search/header, sidebar, list/grid view, sort, Recent, Starred, folders and Archive                                           |
| Each file offered competing Write, Design and Preview decisions                            | Opening work required deciding which technical surface to use                                                     | The name opens the last page and mode; specialised actions live in its menu                                                                                                                   |
| The builder also selected and created whole websites                                       | File management competed with page editing; every editor loaded every full document                               | One document owns the editor. The library handles opening/creation. File and entry selectors use lightweight summaries, and the editor fetches its current document only                      |
| Saving also advanced to another stage                                                      | Repeated saves could move the user, remount the editor and reset context                                          | Save draft / Ctrl/Command+S stays in the current editor, preserving caret, scrolling and history; stage tabs explicitly change tasks                                                          |
| Saving disabled the entire workspace                                                       | Users could not continue typing, and later edits risked being confused with the saved state                       | Saves capture a snapshot. Continued writing remains in the live editor and stays marked unsaved until the next save; conflicting/failed saves retain it                                       |
| Untitled notes were awkward to name                                                        | The visible page heading and the file name were easy to confuse                                                   | Click the persistent filename to rename the local document draft. The library also offers Rename. Page headings and document identity remain separate                                         |
| Menus were ordinary positioned elements inside scrolling panes                             | New/file actions could be clipped or appear outside the visible area                                              | Native top-layer popovers, bounded positioning, keyboard navigation, outside dismissal and Escape/focus restoration                                                                           |
| Personal file organisation had no persistent contract                                      | Stars, folders or recent work could have become browser-specific or affected other collaborators                  | Rust-backed metadata belongs to the stable signed-in principal. It never changes document revision or publication; Archive has Undo and preserves the live site                               |
| Entry authoring repeated a large welcome/task chooser above the work                       | Important selectors/actions scrolled away and existing sections were harder to reach                              | A compact persistent Entries toolbar, document context, section picker and Add entry. Existing sections open first; starting a different kind of entry is disclosed separately                |
| Different editor surfaces placed document identity differently                             | Switching tasks required rediscovering where the user was                                                         | A consistent Documents route and filename lead the editor chrome; the selected page, task and save state remain visible                                                                       |
| A desktop preview remained selected when the window became narrow                          | Mobile-sized editing could show unreadably scaled desktop content                                                 | Preview width follows the mobile breakpoint until the user explicitly chooses Desktop, Tablet or Mobile                                                                                       |
| Shared-design editing lacked an obvious exit once Save stayed in place                     | A template/component sub-editor could leave the user hunting for a way back                                       | A visible Done action returns to the appropriate template/library context, retaining local edits                                                                                              |
| Publication repeated explanations and crowded source review into a narrow checklist column | The actual save/preview/publish decisions were less apparent                                                      | Persistent publication controls, a readable full-width detailed review, fewer repeated explanations and secondary review options. Role, revision and private-content safeguards are unchanged |
| Missing documents and failed library loads had poor recovery paths                         | Blank/loading surfaces could look like an editor that did nothing                                                 | Explicit loading/error states, Retry and a direct Documents route; invalid document URLs return to the library rather than silently opening another file                                      |

## The resulting hierarchy

- **Documents**: find, open, create, rename, copy, combine or organise a document. A private note and a multi-page website use the same document contract.
- **One document**: its filename and draft save state, with Pages, Layout, Content and Review destinations. Saving is an independent action.
- **Pages**: arrange the page pool and navigation through the hierarchy or palace. Page identities continue to anchor links and resume locations when addresses change.
- **Layout / Content**: structure controls or direct writing. The advanced combined editor and reusable design tools remain available deliberately.
- **Entries**: write in named sections through their appropriate forms and private editorial drafts. Sources and schemas stay in the specialised configuration tools.
- **Review**: inspect the saved visitor result and publish explicitly. Code releases, entry permissions and separate palace state retain their actual boundaries.

The library's Archive is personal organisation, not unpublication. Library folders are personal groupings, not website page paths. These distinctions are stated where the user performs the operation rather than requiring them to learn the database model.

## Inspiration and evidence

The changes use familiar workflow patterns, without importing competitor code or claiming feature parity:

- [Google Docs: Create, view, rename and copy files](https://support.google.com/docs/answer/49114?hl=en): distinguish the file list, file identity and editing; keep saving separate from opening another task. Google Docs automatically saves, while this project's ordinary canvas still uses an explicit Save draft. Its optional live shared-draft mode is a separate, existing capability.
- [Adobe Photoshop: Workspace overview](https://helpx.adobe.com/photoshop/using/workspace-basics.html): stable commands, contextual properties and task-specific panels rather than displaying every available control simultaneously.
- [Visual Studio Code: User interface](https://code.visualstudio.com/docs/getstarted/userinterface): separate file exploration from the active editor, preserve context, and keep advanced controls available without making them prerequisites.
- Office/PowerPoint's familiar document and page model informs the overall sequencing: open a file, select a page, work in place, save, then review/share. This pass did not conduct a new hands-on Office comparison.

The first attempted Google Drive organisation URL resolved to a storage-purchase article; it is not used as evidence. The three linked official references above were checked successfully. Earlier source inspections and comparisons remain in [the competitor review](COMPETITOR-REVIEW.md).

## Contracts and implementation boundaries

`workspace_library` stores a principal/document pair, star, folder, archive state and resume location. Visit records validate page identity and editor mode. Summary queries omit full draft definitions. Preferences and visits enforce authentication and mutation origin checks; they neither modify page content nor create new publication versions.

`document-library.ts` owns summary validation, file links, filtering and deterministic sorting. `new-document.ts` shares note/template creation between the library and File operations. The page-address helper is shared by writing-section creation and document merging; readable, non-conflicting addresses are automatic, and manual merge addresses remain secondary. `DocumentTitle` and `ActionPopover` share interaction behaviour. Existing site/page/resource schemas remain canonical; this introduces no competing document format or duplicate page hierarchy.

The canvas keeps a stable editing session keyed by document, page and mode, and advances its saved baseline only after a successful save. Its current state can differ from the in-flight snapshot. Native text history and canvas/document history remain distinct, and save errors do not replace local writing with a remote copy.

## Validation and limits

Observed results: 138 Node tests, 48 Rust tests, 57 distinct Chromium journeys across the broad run and focused reruns, and all 16 core Firefox journeys plus the final 6 library/file checks passed. One existing mailing browser scenario was skipped because its local test mailer was not configured. See [Validation](VALIDATION.md) for the run breakdown.

The new browser journeys cover personal metadata isolation across accounts and sessions, validation/origin rejection, revision/publication preservation, stable page identity after URL changes/removal, library search and organisation, archive/Undo, loading recovery, menu keyboard/focus behaviour, mobile visibility, blank-note/template creation, resumed editing, and typing during a delayed save. Accessibility checks run on the library. Existing copying, merging, shared-format, source-entry, content, layout, media, keyboard, role and publication journeys exercise the new navigation.

Desktop and mobile screenshots are inspected in real browsers with emulated viewport sizes. This is not a physical-device or exhaustive usability study. The canvas is still a responsive website editor rather than a word processor, and whole-document shared editing retains its existing conflict model. Private recovery remains opt-in; ordinary saving is explicit. Public community onboarding and architectural modelling remain outside this UX pass.

To test the change on your VPS, build the latest development preview in Developer releases, select Preview in this browser, and open `/studio`. Existing documents appear immediately; no fresh example installation or live publication is required.
