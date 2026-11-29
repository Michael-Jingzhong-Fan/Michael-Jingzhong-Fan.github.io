# The site workshop

The website now has a document-driven runtime. A versioned site definition contains its own pages, navigation, theme, reusable templates, content sections, custom field schemas and posts. The renderer turns those definitions into Next.js pages. Rust validates and stores definitions in PostgreSQL. Normal editor operations write data, not repository files, so they survive application/container updates and are included in database backups.

The main website is bootstrapped from `backend/default-site.json` once. Its homepage, about page, navigation and page tree are definitions in the same format as every other website. Journal, keepsake cabinet, observatory/productivity tools and the lazy 3D palace are native feature blocks in that definition. Existing journal/memory URLs, uploads, notifications, webhook inbox and Studio remain available. Startup never overwrites an edited site definition. `/studio`, API and deployment-control routes are reserved application infrastructure, not editable pages.

## Use it

1. Open `/studio/sites`, or choose **Pages, templates & websites** in Studio. Sign in with the existing Studio `ADMIN_KEY` if needed.
2. Select the main website or create a separate website with a unique ID. New websites start as private drafts. Their published address is `/sites/<id>/`; the main website stays at `/`.
3. **Pages:** add pages, choose paths and template presets, add/reorder/duplicate/remove blocks. Available blocks are hero (split artwork or text), Markdown, uploaded image, link card, content-section listing (cards/list) and built-in feature.
4. **Templates:** edit shared page layouts, or turn a page into a preset. Changing a template changes every page using it in the draft. Page-specific blocks follow template blocks. Article templates substitute `{{title}}`, `{{summary}}`, `{{body}}` and custom field IDs into text. This is single-pass string substitution, not code execution.
5. **Collections:** add a new blog/content section. Set its name, path, article template and optional fields (text, Markdown, number, date, link, uploaded image, boolean). Create posts directly in the section. Custom field values are also displayed in article details. Mark posts as drafts or eligible for publication.
6. **Appearance/Navigation:** edit branding, colors, typography, motion, footer text, top/sidebar/minimal navigation layout and navigation links/order. Local navigation is scoped to the selected website; HTTPS links can point elsewhere. Removing a navigation link does not delete or unpublish its target.
7. **Save site draft**, then **Preview saved draft**. Preview routes are `/studio/sites/<id>/preview/...` and require an owner session. Ordinary visitors cannot open them. The preview banner identifies the revision and links back to the editor or published site.
8. **Publish saved site** asks for confirmation and atomically replaces that website's published snapshot. Draft posts are removed from the public snapshot, not just hidden in the browser. Unsaved or unapplied source edits disable publication. Refresh an already-open published tab to see its new snapshot.
9. **History:** restore one of the latest 50 saved revisions into a new private draft. Review and publish separately; restoring never silently changes the live site. Stale saves/publishes/restores are rejected rather than overwriting another editing session.
10. **Source:** export/import the version-1 JSON source, or edit it with validation. Importing another ID creates a separate private website. Source contains media references; image binaries need the normal matching database/upload backup. Legacy journal/keepsake data has its existing Studio export and is not embedded in the site source.

Secondary websites can be unpublished, then deleted with confirmation in Appearance. The primary website cannot be deleted/unpublished; a valid homepage is always required. Collection paths own their article child routes; reserved infrastructure routes and legacy journal-detail/memory routes cannot be shadowed.

## Two independent preview workflows

- **Code release previews** (`/_releases`) build separate app containers, databases and photos from Git commits. Publishing a code release preserves production data; it never promotes the preview database.
- **Site drafts** (`/studio/sites`) edit site data within whichever environment you are currently visiting. Publishing here updates that environment only. To edit the real website's content/layout, return to the published code environment first. Experiments made in an isolated code preview remain there; export/import a reviewed site document deliberately if you want to transfer it.

There is no Git push or code rebuild for ordinary page/template/section changes after this runtime is installed. New interactive block implementations or schema versions remain reviewed application code changes. Existing shared native feature blocks keep their original data sources; this is one owner's family of sites, not separate tenant accounts. Productivity tools remain browser-local as before.

## Contracts and limits

`lib/site-builder.ts` provides strict Zod authoring/read contracts; `backend/src/site_builder.rs` uses strict DTOs and semantic validation. Shared positive/negative examples run in both languages. Definitions reject unknown fields, unsupported schemas, duplicate IDs/paths, broken references, invalid typed values, unavailable uploads and executable link/style formats. React escapes text; Markdown does not accept raw HTML. The source is declarative data, not arbitrary uploaded JSX/JavaScript/CSS.

One site has at most 50 pages, 30 templates, 30 sections, 20 custom fields per section, 500 items per section and 50 blocks per page/template, with a 900-KB total definition limit. There are at most 20 sites and 50 saved revisions per site. This document model is suited to a small personal site and whole-site draft snapshots; large catalogs or concurrent editorial teams would need independently versioned items and pagination rather than increasing limits indefinitely. New sites have independent navigation/theme/content, mounted on paths under the existing domain; custom domains require separate DNS/host routing work.

API: public `GET /api/sites` and `/api/sites/:id` return only published data; authenticated `/api/admin/sites` and `/api/admin/sites/:id` create/read/save drafts. Saves accept `{revision, definition}`. `/publish` and `/unpublish` accept `{revision}`, `/restore` accepts `{revision, fromRevision}`, `/preview` returns the saved draft and `/versions` lists saved revision metadata. Site deletion requires an unpublished secondary site and matching revision query. Mutations require the configured Origin and owner cookie. Stale revisions return 409. Public media authorization includes published site snapshots; merely attaching an image to a private draft does not expose it.

## Deploy this update

This feature adds migration `0002_site_builder.sql`. Use the existing code-release panel: build the latest development preview, test `/studio/sites` there, review the migration acknowledgement, then publish the code release. The migration and bootstrap preserve existing content and credentials. After publication, return to the published code environment and use its site workshop for actual site changes.

Do not use the earlier `repair-auth` hotfix for this update: that operator command deliberately refuses migration changes. Across migrations, image-only rollback is insufficient; use the existing matching backup/recovery procedure after reviewing compatibility.
