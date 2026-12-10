# A general builder with a simple starting point

Open **Website builder → Design canvas**. Start with a layout, place components, then the **Content** tab to open the separate writing/media editor. **Review & publish → Publish website** (saves current work before publication; **Save draft** and **Open saved preview** remain available for private review) completes publication. Saving a page never publishes it. [Document workflows](DOCUMENT-WORKFLOW.md) cover private notes, File → Copy/Merge and shared page formats. Live application records and generated forms are available through [Data & apps](APPLICATION-BUILDER.md); a general workflow programming interface remains a separate extension.

## Pages and content

The layout gallery now includes **Knowledge notebook, Documentation hub, Questions & answers, and Personal link page**, alongside the six existing layouts. These are ordinary editable compositions, not separate applications.

The categorized dock includes headings, quotations, callouts, dividers, collapsible sections, tabs, automatic contents lists, page directories, and action buttons. Existing writing, layouts, media, spreadsheets, meetings, checkout, collections, dashboards, and 3D features remain available. Use **+** to insert on touch/keyboard devices, or press **/** outside a text field to focus component search. An expanded/collapsible page outline remains available for selecting and arranging nested sections. Text, headings, quotes, and callouts can be converted through their context menu without rewriting the content.

Drop components into a collapsible section to construct an FAQ or supplementary material. Each child of a tabbed section is a view; its title names the tab. The canvas shows all tab contents for editing. Saved previews and published pages provide working tabs, including arrow/Home/End keyboard controls. The contents list links to titled heading/article/collapsible/tab components; Markdown headings inside an article body are not separately indexed. A tabbed section is one contents/action target; its inactive views are separate content rather than page-wide destinations.

**Pages → Add subpage** creates a nested URL beneath the selected page. Page directories can show all pages or descendants of a chosen parent. Nested pages receive breadcrumbs to existing parent pages. Duplicate page makes an independent page document while retaining explicit links to reusable components. Editing a URL does not automatically move descendants; their paths remain editable in Pages.

## Reusable components and page templates

Linked components own page content; page templates own the surrounding frame. For a shared menu at a frame edge, use a page template. Navigation inside a linked component stays in page flow.

There are three distinct choices:

- **Independent copy:** drag a saved template preset into a page and edit its copy. Multiple sections retain a vertical stack instead of being unexpectedly converted into columns.
- **Linked component:** right-click a component and choose **Save as linked component**, or use **Library → Create reusable component**. This creates a library definition. The original section remains an independent copy; insert the linked definition from **Add → Reuse sections** when you want a linked instance.
- **Shared page template:** select a page template to inherit its frame and shared sections, using the existing Templates workflow.

In **Library**, edit a component's shared design using the same canvas. Saving creates its next numbered version. Existing instances keep their pinned version. Under **Choose editable content fields**, expose only the titles, writing, or links that authors should customize. Saving the field configuration also makes a new version.

Select a linked instance and use Configure to change exposed content or reset a field to its shared default. Changing **Pinned version** asks for review; matching input overrides survive, removed inputs are dropped. Other instances stay unchanged unless you use **Library → Review updates for instances** to stage a reviewed update across page/template instances. Nested references inside saved library versions stay pinned. **Actions → Detach independent copy** keeps the currently resolved design/content while breaking the reference. Instance and nested DOM identities are independent, including internal section actions.

Saved versions cannot be rewritten through the API. Add a version for a design change, or import a copy under a fresh library ID. Restoring a site revision restores that document's library history; this is not a global package registry. Limits are 30 definitions and version numbers through 20. A component with version 20 can be saved as a new component to start a new history. Unused definitions can be deleted from Library; active page/template/library references must be removed or detached first.

## Portable libraries

Use **Export latest version and dependencies** in Library, or **Export template with dependencies** in Templates. A library pack contains the selected version(s), their exact transitive component dependencies, and an optional page template. Unrelated version history, collection records, account data, and credentials are excluded. Whole-site export remains available separately.

Import through **Library → Import component library**. Review what will be created, the supplied author/license information, content-section connections, and media availability. Connect missing sections to an existing content type and upload replacements for missing images/videos. Installation remaps library/template IDs so repeated imports do not overwrite existing designs. It changes the local site draft; save, preview, then publish deliberately. Media files remain separate uploads, not embedded executable payloads or a ZIP archive. Legacy template JSON import/export remains available for simpler presets; use the dependency pack for linked components.

This is a private reusable library and portable sharing format. It is not a hosted public marketplace or an executable plugin installer.

## Appearance and simple behavior

**Appearance** has shared spacing, corner, and typography presets in addition to the existing colors, fonts, motion, and menu placement. **Configure → Appearance & responsive options** offers component surfaces, alignment, spacing, device presentation, and optional retained columns on mobile. Defaults inherit the theme or use responsive stacking. The website footer can be standard or hidden, with per-page/template overrides; the empty canvas has no inherited footer so you can design its ending yourself. Device visibility affects presentation, not authorization: hidden content is still part of the published document.

An **Action button** can open its configured page/HTTPS link, scroll to a chosen section, or show/hide a section. A collapsible target opens/closes its disclosure; another target toggles its visibility. Actions operate within the current page frame. These are explicit local interactions: no arbitrary JavaScript, remote workflow, payment, notification, or database write runs merely because a component renders.

## Save and recover

The canvas's primary **Save draft** applies the design and saves the complete validated site through the revision-checked Rust API. Editing pauses while the request runs so that the saved snapshot cannot close over newer edits. Errors retain the canvas and provide an export. **More actions → Close page editor** remains available when you want to stage changes in the workshop first. Publication is still a separate owner action.

**Browser recovery** is optional and disabled initially. On a trusted device, enable it to retain a local copy for up to seven days. On reopening that page/template/component canvas, restore it explicitly. If the saved base differs, the copy can be downloaded for reconciliation rather than silently overwriting newer work. Disabling recovery or a successful direct save removes its copy. Browser storage can be unavailable; server saves and explicit downloads remain available. Recovery copies contain private page content and should be used only on a trusted browser.

## Contracts, privacy, and deployment

`lib/capabilities.json` defines capability names, versions, fields, defaults, categories, containment, and intrinsic event/action metadata. TypeScript uses it for kinds/defaults/inspectors; Rust embeds the same registry for kinds, versions, containment, and supported actions. Language-specific rendering and validation stay explicit. New settings require validators in both languages and shared acceptance fixtures; the registry is not an executable plugin API.

The site document accepts legacy v1 and new v2 documents. New UI edits use v2. Validation covers missing/cyclic references, input targets and override types, distinct IDs, six levels, and at most 300 expanded components per composed page/template/component. Page-template composition counts toward the same expansion budget. Puck remains a replaceable editor adapter; its internal document is not the server's persistence contract.

Publishing includes only used page templates and reachable pinned library versions. Unused designs and later library versions remain private. Media authorization checks typed media references rather than treating a UUID mentioned in arbitrary writing as publication permission. Existing draft/publication, accounts, private upload, code-preview isolation, and backup rules continue to apply.

Migration **0006_capability_library.sql** records the runtime compatibility boundary without rewriting existing documents. The backend Docker build includes the shared registry and keeps compiler/dependency artifacts in reusable BuildKit caches rather than image layers. Deploy through the existing reviewed code-release workflow: build a private preview, inspect `/studio/sites`, then review publication. Publishing code preserves live content; preview experiments are not copied into live data. No credentials or DNS changes are required by this feature.

## Notion influence and scope

The implementation draws on Notion's documented [block editing](https://www.notion.com/help/writing-and-editing-basics), [synced blocks](https://www.notion.com/help/synced-blocks), [subpages](https://www.notion.com/help/create-a-subpage), [headings/contents](https://www.notion.com/help/columns-headings-and-dividers), [buttons](https://www.notion.com/help/buttons), and [templates](https://www.notion.com/help/guides/start-with-a-template), fetched on 30 November 2026. The useful pattern is composable pages, understandable defaults, reusable content, and optional advanced controls. Our linked components use explicit pinned versions rather than instantly updating every instance like a Notion synced block.

Cross-component data workflows, per-site membership policies, real-time canvas/text collaboration, public marketplace moderation, and arbitrary CSS/JavaScript remain separate extensions. No competitor source code or new dependency was copied into this implementation.

For the current task headings, structure display and save/review flow, see [Builder guidance](BUILDER-GUIDANCE.md).
