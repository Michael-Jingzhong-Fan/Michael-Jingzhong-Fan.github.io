import type { SiteDefinition, SitePage } from './site-builder';
import { newBlock } from './site-builder';
import { parentPage, pageOutline } from './workspace-navigation';
import { expandSnippets, walkBlocks } from './site-library';
import { pagePreview } from './page-presentation';
import { disconnectPageLink } from './page-navigation';
import type { PalaceLayout } from './palace-layout';
import { markdownLinks, rewriteMarkdownLinks } from './markdown-links';
import { solvePalaceSpace, anchorPalaceSpace } from './palace-space';

type LinkSource = {
  blockId: string;
  field: 'link' | 'object-link' | 'text' | 'menu';
  owned: boolean;
};
export type PageEdge = {
  id: string;
  from: string;
  to: string;
  kind: 'child' | 'link';
  sources: LinkSource[];
};
/** The document's paths and real links are authoritative. Neither view stores a second graph. */
export function pageGraph(site: SiteDefinition) {
  const edges: PageEdge[] = [];
  const pageIds = new Set(site.pages.map((page) => page.id));
  const links = new Map<string, PageEdge>();
  const nodes = pageOutline(site.pages).map(({ page, depth }) => {
    const parent = parentPage(site.pages, page.path);
    if (parent)
      edges.push({
        id: 'parent:' + page.id,
        from: parent.id,
        to: page.id,
        kind: 'child',
        sources: [],
      });
    const blocks = expandSnippets(site, [
      ...(site.templates.find((t) => t.id === page.templateId)?.blocks || []),
      ...page.blocks,
    ]);
    return { page, depth, parentId: parent?.id || '', preview: pagePreview(page, blocks), blocks };
  });
  function destination(value: string) {
    let path = value.split(/[?#]/)[0];
    for (const prefix of ['/sites/' + site.id, '/studio/sites/' + site.id + '/preview'])
      if (path === prefix || path.startsWith(prefix + '/')) path = path.slice(prefix.length) || '/';
    return site.pages.find((p) => p.path === path)?.id;
  }
  for (const node of nodes) {
    const owned = new Set(walkBlocks(node.page.blocks).map((b) => b.id));
    function add(to: string | undefined, source: LinkSource) {
      if (!to || to === node.page.id || !pageIds.has(to)) return;
      const key = 'link:' + node.page.id + ':' + to;
      let edge = links.get(key);
      if (!edge) {
        edge = {
          id: key,
          from: node.page.id,
          to,
          kind: 'link',
          sources: [],
        };
        edges.push(edge);
        links.set(key, edge);
      }
      if (!edge.sources.some((s) => s.blockId === source.blockId && s.field === source.field))
        edge.sources.push(source);
    }
    for (const block of walkBlocks(node.blocks)) {
      const modifierSource = {
        blockId: block.id,
        owned: owned.has(block.id),
        field: 'object-link' as const,
      };
      if (block.settings.clickable)
        add(
          block.settings.linkPageId || destination(block.settings.linkHref || ''),
          modifierSource,
        );
      if (block.settings.embedSite && block.settings.embedSite !== site.id) continue;
      const source = { blockId: block.id, owned: owned.has(block.id) };
      if (block.kind !== 'page-embed' || block.settings.clickable === undefined)
        add(block.settings.pageId || destination(block.href), { ...source, field: 'link' });
      for (const link of block.settings.navigationLinks || [])
        add(destination(link.path), { ...source, field: 'menu' });
      for (const url of markdownLinks(block.text))
        add(destination(url), { ...source, field: 'text' });
    }
    for (const link of node.page.frame.navigation || [])
      add(destination(link.path), { blockId: '@page-menu', field: 'menu', owned: true });
  }
  return { nodes, edges };
}

export function connectPages(site: SiteDefinition, from: string, to: string): SiteDefinition {
  const source = site.pages.find((p) => p.id === from),
    target = site.pages.find((p) => p.id === to);
  if (!source || !target || source === target) throw Error('Choose two different pages.');
  if (pageGraph(site).edges.some((e) => e.kind === 'link' && e.from === from && e.to === to))
    return site;
  const next = structuredClone(site);
  next.pages
    .find((p) => p.id === from)!
    .blocks.push({
      ...newBlock('button'),
      title: target.title,
      href: target.path,
      settings: { pageId: target.id },
    });
  return next;
}

/** Layout anchors travel with the document, while navigation remains paths and links. */
export function stabilizePageSpace(before: SiteDefinition, after: SiteDefinition) {
  return anchorPalaceSpace(
    after,
    solvePalaceSpace(pageGraph(after), solvePalaceSpace(pageGraph(before))),
  );
}

/** Remove the actual link, keeping a linked picture/text's content and immutable shared designs. */
export function disconnectPages(site: SiteDefinition, from: string, to: string): SiteDefinition {
  const edge = pageGraph(site).edges.find(
    (e) => e.kind === 'link' && e.from === from && e.to === to,
  );
  if (!edge) return site;
  if (edge.sources.some((s) => !s.owned))
    throw Error(
      'This link belongs to a shared design. Edit the shared template or component to change it.',
    );
  const target = site.pages.find((p) => p.id === to)!;
  const isTarget = (url: string) => {
    const path = url.split(/[?#]/)[0];
    return [
      target.path,
      '/sites/' + site.id + target.path,
      '/studio/sites/' + site.id + '/preview' + target.path,
    ].includes(path);
  };
  let next = structuredClone(site);
  for (const source of edge.sources) {
    if (source.field === 'link') next = disconnectPageLink(next, from, source.blockId);
    else {
      const page = next.pages.find((p) => p.id === from)!;
      if (source.blockId === '@page-menu')
        page.frame.navigation = page.frame.navigation?.filter((n) => !isTarget(n.path));
      else {
        const block = walkBlocks(page.blocks).find((b) => b.id === source.blockId);
        if (!block) continue;
        if (source.field === 'object-link') {
          delete block.settings.linkPageId;
          delete block.settings.linkHref;
          block.settings.clickable = false;
        } else if (source.field === 'menu')
          block.settings.navigationLinks = block.settings.navigationLinks?.filter(
            (n) => !isTarget(n.path),
          );
        else block.text = rewriteMarkdownLinks(block.text, (url) => (isTarget(url) ? '' : url));
      }
    }
  }
  return next;
}

/** Deterministic presentation identity only; all navigation still uses the full page ID. */
function doorId(id: string) {
  let hash = 0x6c62272e07bb014262b821756295c58dn;
  for (const byte of new TextEncoder().encode(id))
    hash = BigInt.asUintN(128, (hash ^ BigInt(byte)) * 0x1000000000000000000013bn);
  const hex = hash.toString(16).padStart(32, '0');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20)}`;
}

/** Canonical page rooms and reciprocal passages; the legacy card adapter retains eight-item batches. */
export function navigationRoom(site: SiteDefinition, pageId?: string, offset = 0) {
  const graph = pageGraph(site);
  const space = solvePalaceSpace(graph);
  const current =
    graph.nodes.find((n) => n.page.id === pageId) || graph.nodes.find((n) => n.page.path === '/')!;
  const related = new Map<string, 'parent' | 'child' | 'link'>();
  if (current.parentId) related.set(current.parentId, 'parent');
  for (const edge of graph.edges) {
    const other =
      edge.from === current.page.id ? edge.to : edge.to === current.page.id ? edge.from : '';
    if (other && !related.has(other))
      related.set(other, edge.kind === 'child' && edge.from === current.page.id ? 'child' : 'link');
  }
  const doors = graph.nodes.filter((n) => related.has(n.page.id));
  const at = Math.min(Math.max(0, offset), Math.max(0, Math.ceil(doors.length / 8) - 1));
  const selected = doors.slice(at * 8, at * 8 + 8);
  const layout: PalaceLayout = {
    rooms: [
      {
        id: 'room-' + doorId(current.page.id),
        name: Array.from(current.page.title).slice(0, 80).join(''),
        width: 12,
        depth: 12,
        style: 'library',
      },
    ],
    doors: [],
    placements: {},
  };
  const targets: Record<string, string> = {};
  const items = selected.map((node, slot) => {
    const id = doorId(node.page.id);
    if (targets[id]) throw Error('Page door identities collided.');
    targets[id] = node.page.id;
    const [x, z, yaw] = [
      [-4, -4, 0],
      [0, -4, 0],
      [4, -4, 0],
      [4, 0, -Math.PI / 2],
      [4, 4, Math.PI],
      [0, 4, Math.PI],
      [-4, 4, Math.PI],
      [-4, 0, Math.PI / 2],
    ][slot];
    layout.placements[id] = { room: layout.rooms[0].id, x, z, yaw };
    return {
      id,
      title: node.page.title,
      subtitle:
        related.get(node.page.id) === 'parent'
          ? '↑ Parent room'
          : related.get(node.page.id) === 'child'
            ? '↓ Child room'
            : 'Linked room →',
      note: node.preview.description.slice(0, 1000),
      imageUrl: node.preview.imageUrl,
      room: 0,
    };
  });
  return { current, graph, space, layout, items, targets, offset: at, count: doors.length };
}

/** A deterministic tree layout for the same rooms; cross-links do not change parentage. */
export function graphPositions(graph: ReturnType<typeof pageGraph>) {
  let leaf = 0;
  const positions = new Map<string, { x: number; y: number }>();
  function place(page: SitePage): number {
    const children = graph.nodes.filter((n) => n.parentId === page.id);
    const xs = children.map((n) => place(n.page));
    const x = xs.length ? (xs[0] + xs.at(-1)!) / 2 : leaf++ * 218 + 32;
    const node = graph.nodes.find((n) => n.page.id === page.id)!;
    positions.set(page.id, { x, y: node.depth * 150 + 36 });
    return x;
  }
  for (const root of graph.nodes.filter((n) => !n.parentId)) place(root.page);
  return positions;
}
