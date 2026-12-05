# Workspace and website user-flow review

For the current file library and persistent editing surfaces, see [Documents library UX review](DOCUMENT-LIBRARY-UX.md). This page also retains the earlier, dated navigation assessment.

The subsequent [document workflow](DOCUMENT-WORKFLOW.md) adds separate Design/Content destinations, File operations, stable page links and shared page-format graphs. Preview's Edit this page now opens the selected page's content editor directly. The review below records the earlier navigation foundation.

Reviewed 2 December 2026, following the editing/navigation fixes in `55e5831`. This pass follows complete tasks, rather than adding more unrelated widgets. It changes navigation and shared interaction components; it introduces no persisted document format or database migration.

## The hierarchy

- **Workspace:** choose a task, website, account or private example playground.
- **Website:** its saved design, visitor navigation, shared sections and publication state.
- **Page:** an address, optional parent page, layout/template and configured functional components.
- **Section/application:** independently stored entries or specialised state, reusable on several pages.
- **Entry:** writing/media and task-specific details, with separate editorial drafts where applicable.

```mermaid
flowchart TD
  W[Workspace] --> S[Website]
  W --> A[Accounts and workspace tools]
  S --> P[Pages and subpages]
  S --> D[Shared sections]
  S --> R[Reusable designs]
  P --> C[Functional components]
  C -->|display the same entries| D
  D --> E[Entries and editorial drafts]
  R -->|supply layouts and components| P
```

A page and a section are different: a page arranges content; a section owns reusable entries. Templates describe reusable design, not a new copy of the entries. The same section may appear as cards, a ranked index, a board or an individual embedded entry. Menus choose which pages visitors see; the page outline describes the website's actual page hierarchy.

## Task entry points

Documents at `/studio` lists work immediately, with search, Recent, Starred, personal folders, Archive and contextual file actions. New notes open in Content; new websites/templates open in Layout. Opening a file restores its last page and mode. The library owns document management, while the editor owns one document's pages. Accounts, examples and release controls remain under Workspace tools. The original journal editor remains at `/studio/legacy`.

The writing workspace selects the website and existing section first. A selected section keeps its own authoring format. Starting a new kind of entry is progressively disclosed when a section is already selected. Writers do not change source schemas, layout bindings or catalogue types inside an entry form. The section-configuration link opens the same website and source in the builder.

The builder retains visual, layout-first editing. Its page navigator sits beside the editing controls on desktop and above them on mobile. Subpages are grouped under the nearest existing parent, preserving sibling order and saved page identities. Selecting a page reveals its editor. Navigation, appearance and reusable designs remain separate from entry authoring; static page collections are explicitly advanced. Sharing controls are secondary, while errors and conflicting shared-draft notices remain visible.

## Context and feedback

Builder URLs retain `site`, `page`, `tool` and selected `source`; writing URLs retain `site` and `source`. Preview's **Edit this page** opens that website and page, instead of silently returning to the default website. Reloading restores the selected context. Embedded workshop/authoring widgets do not rewrite their host page's URL. A requested unavailable website does not silently select another website.

The new shared navigator and URL helpers are internal implementation details, not additional concepts users must configure. `WebsitePageOutline` is a functional component shared across page formats. Preview page selection reuses its outline algorithm.

Website names generate editable addresses; address guidance is a description, not part of the field's accessible name. Builder save/error feedback scrolls into view. The mobile canvas inspector opens as a visible panel, with independent scrolling and a persistent Close button; it starts closed on a narrow screen and closes when resizing into the mobile layout. Desktop keeps the inline inspector. Its Close action retains the canvas document. Selection-driven visibility is derived from the selected component rather than an extra state update during rendering.

Entry cards retain Edit and their applicable activity controls. Connections, history and deletion sit under **Manage entry** for editors. Refresh/export are secondary collection tools. Reader connections remain available without exposing editing controls. These controls use the existing record/history/permission contracts.

## Protecting work

The common guard covers registered entry forms, section settings, site drafts, visual canvases, ranking placements, palace plans, activity notes and conversation composers. Normal navigation links ask before discarding changes; refresh/tab-close uses the browser's native protection. A confirmed full-page link avoids a second immediate browser prompt. Downloads, links opening another tab and same-document anchors leave the current editor intact. Links during registered saves/uploads show a visible wait message. This is not a blanket interception of every browser-history action; existing canvas/IDE browser recovery remains a separate facility.

Switching conversation rooms or opening a new conversation asks before discarding an unsent message. Room changes are disabled while sending, and failed sends retain the message and existing retry identity. Unsent private messages are not newly copied into browser storage. The IDE retains its existing explicit local recovery and stale-revision behavior rather than receiving a competing draft system. Its leave warnings, and those of the scratch editor, share the common guard. Older separate leave listeners were removed to avoid double confirmation.

Creating a task-based writing page now constructs its own page metadata. It no longer copies the homepage's representative embedded-component reference. The homepage and existing references are preserved.

## Inspiration and evidence

The hierarchy follows familiar patterns: Notion's pages/subpages and entries separated from database views; presentation tools' task-focused starting points and contextual inspectors; Puck's component configuration reused between editor and renderer. We retain responsive layouts and functional components rather than exposing arbitrary CSS/React construction to authors.

Official documentation read during this pass:

- [Notion: Create a page](https://www.notion.com/help/create-your-first-page), including its explanation of nested pages.
- [Notion: Intro to databases](https://www.notion.com/help/intro-to-databases), including inline/full-page presentations of the same database concept.
- [Puck: Component configuration](https://www.puckeditor.com/docs/integrating-puck/component-configuration), including configuration/data driving both the editor and renderer.

The attempted Framer `/academy/lessons/pages` URL returned 404 and is not treated as evidence. The earlier [competitor review](COMPETITOR-REVIEW.md) records broader source inspection. This pass did not copy competitor code or claim a hands-on benchmark of their products. Hover-only controls were deliberately avoided because touch and keyboard use matter here.

## Review coverage

The review traced workspace authentication, website selection/creation, nested page selection, page design, shared templates/libraries, section configuration, entry creation/drafts/history, individual embeds, saved preview, publication, shared-draft conflicts, invitation/viewer access, mobile canvas insertion, ranking, palace planning, conversations and IDE recovery. Game, recipe, music, spreadsheet and media tools retain their specialised behavior inside the same page/compiler contracts; they are not flattened into one generic entry interaction.

Current automated results and their limits are recorded in [Validation](VALIDATION.md). Test sites are isolated fixtures. No live VPS release is published by this work.

To review on your server, build and select the new development preview, open **Studio**, open a document and choose **Pages**, select a subpage, preview it and use **Edit this page**. Try the document menu’s **Edit entries** and then **Configure this section**. Existing example copies still work; a fresh copy is optional for these workspace changes.
