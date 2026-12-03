# Authoring and navigation review

This revision addresses the navigation, editing, ranking and configuration problems found while testing `97f8ffd`. The fixes apply to the shared components, rather than introducing a separate editor for each template.

## Workflow and wayfinding

Studio has a consistent workspace navigation bar. A website draft preview has its own **Website home**, **All examples**, **Website builder**, **Studio** and **Go to page** controls. These preserve the current site-preview context instead of relying on browser history. Preview navigation stays compact and sticky on mobile. The header also has an explicit Home destination.

The website builder's main journey is **Pages → Design canvas → Content → Review & publish**. Secondary tools group page navigation/appearance, entries/applications, reusable designs and advanced controls. Preview saved draft explicitly shows the saved version, while unsaved work stays in the editor. See [Document workflows](DOCUMENT-WORKFLOW.md) for File operations and shared page formats.

The examples landing pages group tasks into personal writing, reviews/collections, work, people, and advanced tools. The website home links to these sections; it no longer mounts every live editor and application in one long page. Existing playgrounds are retained. Create a fresh copy to obtain the v3 example pages.

## Editing and closing

All generated entry forms use the same native modal surface. Opening Edit from a card far down a page immediately exposes the form, contains keyboard focus and restores focus on close. A fixed header identifies the entry and exposes Close; a fixed footer retains Save, Cancel and validation errors while the fields scroll. Only changed entries ask to discard edits. Saving public entries still stages private drafts and produces visible feedback explaining the publication step. Private entry saves also provide visible feedback.

The legacy inline Studio editor scrolls into view and focuses its first control. Section settings reuse the same dialog surface, fixed actions and dirty-edit confirmation as entry editing. Save errors in both the writing workbench and saved-draft editor appear inside the active dialog. Long activity and cropping dialogs retain visible close controls. Save and reload controls in ranking stay present, with disabled states when a placement is not ready. Permissions and processing states still govern whether actions are enabled.

## Ranking

Film, music-review and relative-tier templates reuse one ranking component:

1. Drag an entry into a visible gap in the ordered list. On touch or with a keyboard, select an entry and activate a gap.
2. The placement pane opens automatically. The chosen entry is a draggable card between the upper and lower neighbour. Move it vertically to express relative closeness. Keyboard users focus the card and use arrows, Shift + arrows, Home or End.
3. Save position and ratings. The existing revision-checked Rust ranking API retains exact numeric positions and recalculates relative scores. The list reloads after successful saves; stale edits preserve the proposed placement and show an error.

There is no separate position slider. An end placement extends the index and does not pretend to have two neighbours. A lone entry retains the existing 2.5 rating. Lists render in bounded increments; candidate search covers the complete index. New music-review sections enable ranking by default. For an older music section, enable **Relative ranking and computed ratings** in its section's Community features.

## Section configuration belongs in the builder

`lookup` is an optional source-definition field: `none`, `film`, `music`, `image` or `problem`. Website/section presets supply the default. Authors see a task-specific lookup, such as **Find a film**, rather than a dropdown asking whether a film review is actually music or a coding problem. Owners configure the choice in **Data & apps → Edit data source → Entry lookup catalogue**.

Legacy definitions use a conservative field-based default. Both Rust and TypeScript validate the configured kind. Existing linked entries and drafts prevent an incompatible catalogue change; disabling lookup retains existing attachments. The generic upload, crop, catalogue transport and record form remain shared internal implementations.

## Mixed blog and individual entry embeds

The new **A mixed personal blog** example embeds film, music and recipe entries and links to their individual review pages. Those pages and the original indexes read the same records. Editing an entry in one location updates its other displays; no content copy is maintained.

A normal Live application component can display an entire section or one selected entry. Configure **Data source → Find an entry to embed → Display entries**. Search is source-scoped and bounded; changing the source clears the entry binding. Stored settings pair `resourceId` with optional `recordId`; the resource API accepts a source-scoped `record` filter. Existing privacy rules apply to that read, so an identifier never grants access. Missing/deleted/private entries show an unavailable state. Reusable design packs disconnect both bindings, while reviewed content packages remap both identities.

Migration 0023 records a persisted-format compatibility boundary for the new JSON fields. It does not rewrite user content. The release manager will require its normal migration review and prevent an image-only rollback into a runtime that rejects these fields.

## Test from the releases panel

Build the new recovery-branch commit and select **Preview in this browser** on its release card. Open **Studio → Filled template examples → Make a fresh test copy → Create filled examples**. Begin with **A mixed personal blog**, then try films, music, recipes and the editor from a long list. Test the same steps on mobile. Publishing the code release or a website is a separate action; none of this requires publishing to live content.
