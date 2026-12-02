# A clearer builder journey

The main workflow has three destinations, always named and positioned consistently:

1. **Pages:** organise the website, choose a page, change its name/address, and add subpages. The prominent **Pages & hierarchy** heading identifies this task; the adjacent **Website outline** keeps navigation separate from the selected page's settings.
2. **Design canvas:** choose the selected page's layout, then add and configure components. These are two working modes, not a series of compulsory dialogs. Choosing a layout advances to Add; existing designs can skip directly to Add. Reusable sections are an alternative component source inside Add, rather than an obligatory third step.
3. **Review & publish:** save privately, open the saved website preview, then publish the whole saved website when ready. The review screen states whether there are unsaved changes and which revision visitors currently see. Editors can review but only owners can publish. Publication still requires explicit confirmation and a matching saved revision.

The canvas's prominent **Save & review** action persists the draft and opens Review & publish. A failed save keeps the canvas and its writing intact. **More actions → Keep changes in workshop** supports returning to an unsaved workshop draft without competing with the normal save action. The regular workshop retains **Save site draft** for quick saves; **Continue to review** enters the review stage. Reload and direct preview links are secondary under **Draft options**.

## Reading the structure

The canvas's **Structure / Content** switch replaces page copy and working widgets with labelled schematic regions. Nested drop zones and columns remain available for arranging components. It avoids rendering rich content in this mode; it does not merely blur text. Content view restores the actual design and text editing. The choice is remembered in this browser, and never changes saved page content or the published website.

The page outline starts with just page names and nesting. **Show page details** reveals addresses and explanatory guidance. Names remain visible because they identify the destinations being organised. This display option does not rename pages or change their menus.

Task headings use one shared landmark component: a rose-gold edge, bordered surface, clear sans-serif title and short guidance. The same pattern appears in the workshop, outline and canvas dock. The mobile workflow wraps without horizontal page overflow, and the final publication controls are grouped in a single review region.

## Checks

`tests/builder-guidance.spec.ts` covers the complete website-creation journey through the real Rust API: page hierarchy landmarks, optional details, nested structure placeholders, restoring content, saving privately, actual saved preview, publication, browser preference persistence and mobile overflow. Existing canvas/reuse, recovery, mailing-list, collaboration and publication tests exercise the updated labels and paths. Display settings are not part of the document schema, so no database migration or content conversion is required.
