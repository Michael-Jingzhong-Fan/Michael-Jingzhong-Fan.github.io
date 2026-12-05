import { reservedPath, type SiteDefinition } from './site-builder';
import { walkBlocks } from './site-library';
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
  const replacements = new Map<string, string>();
  for (const p of next.pages)
    if (p.id === id || (old !== '/' && p.path.startsWith(old + '/'))) {
      replacements.set(p.path, p.id === id ? path : path + p.path.slice(old.length));
      p.path = replacements.get(p.path)!;
    }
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
  for (const group of [
    ...next.pages,
    ...next.templates,
    ...next.snippets.flatMap((s) => s.versions.map((v) => ({ blocks: [v.root] }))),
  ])
    for (const b of walkBlocks(group.blocks)) {
      b.href = link(b.href);
      if (b.settings.parentPath) b.settings.parentPath = link(b.settings.parentPath);
      b.text = b.text.replace(/\]\((\/[^\s)]*)\)/g, (_m, url: string) => '](' + link(url) + ')');
      if (b.settings.navigationLinks)
        for (const n of b.settings.navigationLinks) n.path = link(n.path);
    }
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
  for (const group of [
    ...next.pages,
    ...next.templates,
    ...next.snippets.flatMap((s) => s.versions.map((v) => ({ blocks: [v.root] }))),
  ])
    for (const b of walkBlocks(group.blocks)) {
      if (b.settings.pageId === id || b.href === page.path) {
        delete b.settings.pageId;
        b.href = '';
      }
      if (b.settings.navigationLinks)
        b.settings.navigationLinks = b.settings.navigationLinks.filter((n) => n.path !== page.path);
    }
  return next;
}
export function movePage(site: SiteDefinition, id: string, parentId: string) {
  const page = site.pages.find((p) => p.id === id),
    parent = site.pages.find((p) => p.id === parentId);
  if (!page || page.path === '/') throw Error('The homepage stays at the top of the website');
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
