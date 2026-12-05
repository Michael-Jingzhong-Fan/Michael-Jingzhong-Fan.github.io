# A clearer builder journey

The main workflow has four destinations, always named and positioned consistently:

1. **Pages:** organise the website, choose a page, change its name/address, and add subpages. The prominent **Pages & hierarchy** heading identifies this task; the adjacent **Website outline** keeps navigation separate from the selected page's settings.
2. **Design canvas:** choose the selected page's layout, then add and configure components. These are two working modes, not a series of compulsory dialogs. Choosing a layout advances to Add; existing designs can skip directly to Add. Reusable sections are an alternative component source inside Add, rather than an obligatory third step.
3. **Content:** fill writing, images, links and media without the layout dock. Applications link to their own entry editor. Ordinary owner edits open this simpler mode directly; the full combined editor remains an explicit advanced choice.
4. **Review & publish:** save privately, open the saved website preview, then publish the whole saved website when ready. The review screen states whether there are unsaved changes and which revision visitors currently see. Editors can review but only owners can publish. Publication still requires explicit confirmation and a matching saved revision.

**Save draft** saves privately and keeps the current editor, caret, scroll and undo history. The persistent stage tabs switch between Pages, Layout, Content and Review & publish independently of saving. A failed save keeps the canvas and its writing intact. **More actions → Close page editor** returns to Pages while retaining local changes. The regular workshop retains **Save site draft** for quick saves; **Continue to review** enters the review stage. Reload and direct preview links are secondary under **Draft options**. **File** groups new documents, copies, reviewed merges and the route to publication; see [Document workflows](DOCUMENT-WORKFLOW.md).

## Reading the structure

The Design canvas's **Structure / Content** display switch replaces page copy and working widgets with labelled schematic regions. Nested drop zones and columns remain available for arranging components. It avoids rendering rich content in this mode; it does not merely blur text. Content display restores the actual appearance and enables direct text editing. The separate Content destination hides layout and insertion tools. The choice is remembered in this browser, and never changes saved page content or the published website. Content editing itself always displays actual writing.

The page outline starts with just page names and nesting. **Show page details** reveals addresses and explanatory guidance. Names remain visible because they identify the destinations being organised. This display option does not rename pages or change their menus.

Task headings use one shared landmark component: a rose-gold edge, bordered surface, clear sans-serif title and short guidance. The same pattern appears in the workshop, outline and canvas dock. The mobile workflow wraps without horizontal page overflow, and the final publication controls are grouped in a single review region.

## Checks

`tests/builder-guidance.spec.ts` covers the complete website-creation journey through the real Rust API: page hierarchy landmarks, optional details, nested structure placeholders, restoring content display, saving privately, actual saved preview, publication, browser preference persistence and mobile overflow. Existing canvas/reuse, recovery, mailing-list, collaboration and publication tests exercise the updated labels and paths. Display preferences stay outside the document schema. The new optional format/link contracts have their own migration compatibility marker, described in [Document workflows](DOCUMENT-WORKFLOW.md).
