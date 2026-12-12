import { buildExampleSite } from './template-examples';
import { siteSchema, siteRecord } from './site-builder';
import { walkBlocks } from './site-library';
import { rewritePageReferences } from './page-link-rewrite';
import { createExampleMedia } from './example-media';
import { request } from './api';
import { pageGraph } from './page-graph';

/** Retain a chosen example and its embedded/linked pages, with only their own data sources. */
export function exampleDocument(kit: ReturnType<typeof buildExampleSite>, path?: string) {
  const next = structuredClone(kit);
  if (path) {
    const root = next.site.pages.find((p) => p.path === path);
    if (!root) throw Error('Choose an example that still exists.');
    const kept = new Set([root.id]);
    const graph = pageGraph(next.site);
    for (let changed = true; changed;) {
      changed = false;
      for (const edge of graph.edges)
        if (kept.has(edge.from) && !kept.has(edge.to)) {
          kept.add(edge.to);
          changed = true;
        }
    }
    next.site.pages = [root, ...next.site.pages.filter((p) => p.id !== root.id && kept.has(p.id))];
    const resources = new Set(
      walkBlocks(next.site.pages.flatMap((p) => p.blocks)).map((b) => b.settings.resourceId),
    );
    next.resources = next.resources.filter((r) => resources.has(r.id));
    const previous = root.path;
    root.path = '/';
    rewritePageReferences(next.site, (value) => {
      const key = value.split(/[?#]/)[0];
      return key === previous ? '/' + value.slice(key.length) : value;
    });
    next.site.name = Array.from(root.title).slice(0, 80).join('');
    // A complete example already has a curated menu; its page directory reaches the rest.
    if (previous !== '/')
      next.site.navigation = next.site.pages.map((p) => ({
        label: Array.from(p.title).slice(0, 80).join(''),
        path: p.path,
      }));
    if (next.site.pagePalace)
      for (const [id, page] of Object.entries(next.site.pagePalace.pages))
        if (!kept.has(page)) {
          delete next.site.pagePalace.pages[id];
          delete next.site.pagePalace.layout.placements[id];
        }
  }
  next.site.description = 'An editable copy of a filled template. Sample content can be replaced.';
  return { ...next, site: siteSchema.parse(next.site) };
}

/** Every click creates independent page/source/entry IDs, never edits the example playground. */
export async function createExampleDocument(path?: string, progress?: (message: string) => void) {
  const media = await createExampleMedia(progress, {
    images:
      !path ||
      [
        '/shop',
        '/shop-checkout',
        '/shop-enquiries',
        '/library-tools',
        '/personal-home',
        '/mixed-journal',
        '/film-note',
        '/song-note',
        '/recipe-note',
        '/keepsakes',
        '/palace',
        '/films',
        '/music',
        '/recipes',
        '/art',
        '/boards',
        '/places',
      ].includes(path),
    audio: !path || ['/mixed-journal', '/song-note', '/music'].includes(path),
  });
  const id = 'document-' + crypto.randomUUID().slice(0, 8);
  const kit = exampleDocument(buildExampleSite(id, media), path);
  progress?.('Creating your private document…');
  const saved = siteRecord.parse(
    await request('admin/site-kits', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(kit),
    }),
  );
  return saved;
}
