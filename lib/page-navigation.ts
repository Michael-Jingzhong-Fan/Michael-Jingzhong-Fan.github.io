import { reservedPath, sitePath, type SiteDefinition } from './site-builder';
import { rewritePageReferences } from './page-link-rewrite';
/** Page identity and on-page writing are independent from its name and default menu labels. */
export function renamePageLabel(site: SiteDefinition, id: string, title: string) {
  const page = site.pages.find((p) => p.id === id);
  if (!page) throw Error('The page no longer exists.');
  const previous = page.title;
  page.title = title;
  for (const links of [
    site.navigation,
    ...site.pages.map((p) => p.frame.navigation || []),
    ...site.templates.map((t) => t.navigation),
  ])
    for (const link of links)
      if (link.path === page.path && link.label === previous)
        link.label = Array.from(title).slice(0, 80).join('');
}
/** Human names suggest safe, unoccupied URL namespaces; identifiers stay behind the UI. */
export function suggestPageFolder(site: SiteDefinition, name: string, fallback = 'pages') {
  const slug =
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 60)
      .replace(/^-|-$/g, '') || fallback;
  let path = '/' + slug,
    suffix = 2;
  const occupied = [...site.pages, ...site.collections].map((p) => p.path);
  while (
    reservedPath(path) ||
    occupied.some((p) => p === path || path.startsWith(p + '/') || p.startsWith(path + '/'))
  )
    path = '/' + slug + '-' + suffix++;
  return path;
}
export function renamePage(site: SiteDefinition, id: string, path: string): SiteDefinition {
  const next = structuredClone(site),
    page = next.pages.find((p) => p.id === id);
  if (!page) return next;
  const old = page.path;
  if (path === old) return next;
  if (old === '/') throw Error('The homepage keeps its / address.');
  if (path === '/' || !sitePath.safeParse(path).success || reservedPath(path))
    throw Error('Use an available page address such as /travel/notes.');
  const replacements = new Map<string, string>();
  for (const p of next.pages)
    if (p.id === id || (old !== '/' && p.path.startsWith(old + '/'))) {
      replacements.set(p.path, p.id === id ? path : path + p.path.slice(old.length));
      p.path = replacements.get(p.path)!;
    }
  const paths = [...next.pages, ...next.collections].map((p) => p.path);
  if (new Set(paths).size !== paths.length)
    throw Error('That address or one of its child addresses is already in use.');
  for (const value of replacements.values())
    if (!sitePath.safeParse(value).success || reservedPath(value))
      throw Error('A child page would have an invalid address. Choose another parent or address.');
    else if (next.collections.some((c) => value.startsWith(c.path + '/')))
      throw Error('That section owns its child addresses. Choose another parent or address.');
  function link(value: string) {
    const key = value.split(/[?#]/)[0];
    return replacements.has(key) ? replacements.get(key)! + value.slice(key.length) : value;
  }
  for (const nav of [
    next.navigation,
    ...next.templates.map((t) => t.navigation),
    ...next.pages.map((p) => p.frame.navigation || []),
  ])
    for (const item of nav) item.path = link(item.path);
  rewritePageReferences(next, link);
  return next;
}
export function removePage(site: SiteDefinition, id: string): SiteDefinition {
  const page = site.pages.find((p) => p.id === id);
  if (!page || page.path === '/' || site.pages.length <= 1)
    throw Error('Keep a homepage in this document');
  const next = structuredClone(site);
  if (next.pagePalace)
    for (const [object, pageId] of Object.entries(next.pagePalace.pages))
      if (pageId === id) {
        delete next.pagePalace.pages[object];
        delete next.pagePalace.layout.placements[object];
      }
  next.pages = next.pages.filter((p) => p.id !== id);
  for (const p of next.pages) if (p.formatLink?.parentId === id) delete p.formatLink;
  next.navigation = next.navigation.filter((n) => n.path !== page.path);
  for (const p of next.pages)
    if (p.frame.navigation)
      p.frame.navigation = p.frame.navigation.filter((n) => n.path !== page.path);
  for (const t of next.templates) t.navigation = t.navigation.filter((n) => n.path !== page.path);
  rewritePageReferences(next, (value) => (value.split(/[?#]/)[0] === page.path ? '' : value), id);
  return next;
}
export function movePage(site: SiteDefinition, id: string, parentId: string) {
  const page = site.pages.find((p) => p.id === id),
    parent = site.pages.find((p) => p.id === parentId);
  if (!page || page.path === '/') throw Error('The homepage stays at the top of the website');
  if (parentId && !parent) throw Error('Choose a parent page that still exists.');
  if (parent && (parent.id === id || parent.path.startsWith(page.path + '/')))
    throw Error('A page cannot contain its own parent');
  const folder = parent && parent.path !== '/' ? parent.path : '';
  return renamePage(site, id, folder + '/' + page.path.split('/').at(-1));
}

/** Removing a navigation edge must not delete the content of a linked image/section. */
export function disconnectPageLink(
  site: SiteDefinition,
  pageId: string,
  blockId: string,
): SiteDefinition {
  const next = structuredClone(site),
    page = next.pages.find((p) => p.id === pageId);
  if (!page) return next;
  function visit(blocks: SiteDefinition['pages'][number]['blocks']): typeof blocks {
    return blocks.flatMap((block) => {
      if (block.id === blockId) {
        if (block.kind === 'button' && block.children.length === 0) return [];
        delete block.settings.pageId;
        block.href = '';
      }
      block.children = visit(block.children);
      return [block];
    });
  }
  page.blocks = visit(page.blocks);
  return next;
}
