# Design a website from its layout

Open **Website builder** in the footer or Studio. The default **Design canvas** tab starts the visual workflow; detailed content, theme and publication controls remain in the workshop. Existing websites and content are preserved until you deliberately change their drafts.

## 1. Choose the shape

Create a website with a starting layout, or select an existing page and open its canvas. The Layout dock contains **Scrolling story, Sidebar workspace, Dashboard, Magazine, Gallery and Empty canvas**. Each preset is a working composition of the same navigation, sections and application components you can arrange yourself. Applying a layout asks before replacing the editable page regions.

The page frame chooses whether to use the website's existing global menu, a template's menu, or independent navigation docks. It also chooses vertical scrolling, magazine or dashboard arrangement. Individual pages can override their inherited frame without changing every page using a template.

## 2. Arrange navigation and regions

Choose **2 · Add**. The component dock has six categories:

- **Sections & boxes:** two boxes, three boxes, or a narrow sidebar beside wider content. Nest sections to create subsections; they stack on mobile.
- **Navigation:** a ready-made menu that can sit at the top, bottom, left or right edge, or within ordinary page content. Multiple menus can share an edge.
- **Writing & links:** introductions, formatted articles, link cards and searchable content libraries.
- **Photos & video:** processed image uploads and native MP4/WebM playback.
- **Data & applications:** spreadsheets and the existing journal, keepsakes, productivity dashboard and memory palace.
- **Calls & checkout:** meeting rooms and hosted payment links.

Drag a component from the dock into the page or into an existing section. Insertion indicators show its place. **Navigation docks snap into the four labelled edge regions:** top/bottom orientation is horizontal, left/right is vertical. Those regions remain edge-bound when the page width changes. Ordinary content stays in the central content regions. This is responsive layout snapping, not free pixel coordinates.

Right-click a component to **Configure, Duplicate, Move earlier/later, Remove, Save as reusable section**, or snap navigation to another edge. The inspector's **Actions** button and Shift+F10 provide the same menu. Use the **+** on a dock card to add it to the selected section or the end of the page on touch/keyboard devices. Undo/Redo become available after the editor records its short undo checkpoint.

Navigation can be **always visible or collapsible**, optionally stay visible during scrolling, and use the website links or its own links. No arbitrary CSS is needed. Desktop, Tablet and Mobile preview buttons exercise real iframe viewport/media-query layouts. The editor's labelled empty-edge rails are authoring controls; published pages contain only configured navigation.

## 3. Fill and reuse

Design mode configures structure and behaviour. Use the **Content** tab to open the separate writing, uploads, links and media editor. **Save draft** saves without changing your current task. Select or right-click a component there to edit it without the layout dock. **More actions → Full page editor** deliberately exposes both sets of controls. Text/media/tools use the same rendering primitives as the published website. Existing server applications are labelled placeholders in the canvas and run in the saved private preview.

**Save as reusable section** captures the selected component and its nested contents. **Save page as reusable template** captures the effective page, including inherited sections, its frame and navigation choices. These actions apply the current canvas into the local site draft and return to the workshop; **Save site draft** persists both the design and new template. The **Add → Reuse sections** dock offers saved templates as draggable components with fresh nested identities. Copies can be edited independently.

For shared page layouts, choose a template in **Pages → Page template**. Use **Templates → Open visual template canvas** to edit its shared sections and frame. Its changes affect pages that inherit it when the site is published. A frame-only template can omit content regions; articles using it retain the default title and body. Inherited sections are labelled in a page canvas; edit their template to change them. Template JSON packs can still be exported/imported for sharing with other people. Use **Appearance → Export reusable theme / Import reusable theme** to share site colors, typography, motion and global menu style separately from content. Theme packs contain no pages, posts or account data. Imports change only the private site draft until you save and publish; page-specific frame overrides still apply. The detailed component forms and source JSON are available under explicitly advanced controls.

## 4. Review and publish

**Review & publish → Publish website** saves current document changes before publishing. **Save draft** and **Open saved preview** remain available for a private review. Both editors save directly through the Rust API. **More actions → Close page editor → Save site draft** remains available for staging local changes. Applying or saving a design never publishes it. Owners retain publication control; invited editors can co-edit saved drafts, and viewers can preview them. Existing conflict protection and history apply to page frames and navigation too.

Site data belongs to the environment you are viewing. Experiments made in a code-release preview stay in that preview database. Return to the published code environment for real content changes, or deliberately transfer a reviewed exported document.

## Persistence and deployment

`Page.frame` adds validated `navigationStyle`/`composition` overrides with inherited defaults for older documents. Navigation modules add validated edge, behavior, sticky and link settings. `lib/page-design.ts` supplies the shared region partitioning, prefab library and preset capture; `lib/visual-adapter.ts` maps Puck slots to ordinary page definitions. Public rendering uses the same page-region model. No Puck-specific data, scripts or drag coordinates are stored in website definitions.

Migration `0005_canvas_frames.sql` records this additive document-contract boundary in the release registry without rewriting existing site content. Older runtimes reject the new fields; use the reviewed migration release workflow and matching backup procedure instead of an image-only downgrade.

The previously accepted release `a7dc728` was fast-forwarded to GitHub `main` on 30 November 2026. This redesign is developed on `recovery/in-between` for the next private preview. Moving a Git branch does not change the VPS's published-image pointer. Use `/_releases` to build and select the new development preview, then review and publish after testing. Saved credentials are unchanged.

See [the general builder guide](BUILDER-CAPABILITIES.md) for the expanded layout/content library, linked components, portable dependencies, Notion-inspired pages, appearance controls and browser recovery.

For the current task headings, structure display and save/review flow, see [Builder guidance](BUILDER-GUIDANCE.md).
