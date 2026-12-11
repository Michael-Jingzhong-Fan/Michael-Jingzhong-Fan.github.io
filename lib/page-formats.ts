import { reconcilePagePresentations } from './page-presentation';
import builderLimits from './builder-limits.json';
import { type SiteDefinition, type SitePage, type SiteBlock } from './site-builder';
import { freshBlocks } from './page-design';
import { walkBlocks } from './site-library';
import type { ModuleSettings } from './site-modules';

// Content never flows through a format link. Atomic module behaviour is part of the design;
// uploaded media, entry bindings and authored copy remain local to each page.
const contentSettings = new Set<string>([
  'composedContent',
  'pageId',
  'linkPageId',
  'linkHref',
  'clickable',
  'videoUrl',
  'audioUrl',
  'recordId',
  'resourceId',
  'telemetryDemo',
  'mailingListId',
  'overrides',
  'cells',
  'columnHeaders',
  'currency',
  'editorText',
  'editorSyntax',
  'embedSite',
  'parentPath',
  'callRoom',
  'amount',
  'checkoutUrl',
] satisfies (keyof ModuleSettings)[]);
type Flat = { block: SiteBlock; parent: string | null; order: number; content?: boolean };
function flatten(blocks: SiteBlock[], parent: string | null = null): Flat[] {
  return blocks.flatMap((block, order) => [
    { block, parent, order },
    ...flatten(block.children, block.id),
  ]);
}
function signature(node: Flat) {
  const { block, parent, order } = node;
  return JSON.stringify({
    kind: block.kind,
    layout: block.layout,
    version: block.version,
    parent: node.content ? null : parent,
    order: node.content ? 0 : order,
    settings: Object.fromEntries(
      Object.entries(block.settings)
        .filter(([k]) => !contentSettings.has(k))
        .sort(([a], [b]) => a.localeCompare(b)),
    ),
  });
}
function designNodes(
  blocks: SiteBlock[],
  parent: string | null = null,
  insideContent = false,
): Flat[] {
  let order = 0;
  return blocks.flatMap((block) => {
    const content = insideContent || block.settings.authoringLayer === 'content';
    return [
      { block, parent, order: content ? 0 : order++, content },
      ...designNodes(block.children, block.id, content),
    ];
  });
}
export type FormatUnit = { id: string; label: string; change: 'added' | 'removed' | 'changed' };
export function changedFormat(before: SitePage, after: SitePage): FormatUnit[] {
  const old = new Map(designNodes(before.blocks).map((n) => [n.block.id, n])),
    next = new Map(designNodes(after.blocks).map((n) => [n.block.id, n]));
  const units: FormatUnit[] = [];
  for (const id of new Set([...old.keys(), ...next.keys()])) {
    const a = old.get(id),
      b = next.get(id);
    // Adding, removing or arranging writing is local. Existing copied content
    // still participates in reviewed typography, appearance and behaviour changes.
    if ((!a || !b) && (a?.content || b?.content)) continue;
    if (!a || !b || signature(a) !== signature(b))
      units.push({
        id,
        label: (b || a)!.block.title || (b || a)!.block.kind,
        change: !a ? 'added' : !b ? 'removed' : 'changed',
      });
  }
  if (
    JSON.stringify([before.frame, before.templateId]) !==
    JSON.stringify([after.frame, after.templateId])
  )
    units.unshift({ id: '@frame', label: 'Page menus and frame', change: 'changed' });
  return units;
}
export function formatBase(site: SiteDefinition, page: SitePage): SitePage {
  const seen = new Set<string>();
  let p = page;
  while (p.formatLink) {
    if (seen.has(p.id)) throw Error('Page formats cannot contain a cycle');
    seen.add(p.id);
    const parent = site.pages.find((x) => x.id === p.formatLink!.parentId);
    if (!parent) throw Error('The base page is missing');
    p = parent;
  }
  return p;
}
export function effectivePage(site: SiteDefinition, page: SitePage): SitePage {
  const template = site.templates.find((t) => t.id === page.templateId);
  return {
    ...page,
    templateId: '',
    blocks: [...(template?.blocks || []), ...page.blocks],
    frame: {
      ...(page.frame.navigation !== undefined || template?.navigation.length
        ? { navigation: structuredClone(page.frame.navigation ?? template!.navigation) }
        : {}),
      navigationStyle:
        page.frame.navigationStyle === 'inherit'
          ? template?.navigationStyle && template.navigationStyle !== 'inherit'
            ? template.navigationStyle
            : site.theme.navigationStyle
          : page.frame.navigationStyle,
      composition:
        page.frame.composition === 'inherit'
          ? template?.composition || 'stack'
          : page.frame.composition,
      footerStyle:
        page.frame.footerStyle && page.frame.footerStyle !== 'inherit'
          ? page.frame.footerStyle
          : template?.footerStyle,
    },
  };
}
export function duplicatePage(site: SiteDefinition, page: SitePage): SitePage {
  if (site.pages.length >= builderLimits.pages)
    throw Error('This document has reached its page limit');
  const copy = structuredClone(page);
  delete copy.spatial;
  copy.id = 'page-' + crypto.randomUUID();
  copy.title = Array.from(page.title + ' copy')
    .slice(0, 180)
    .join('');
  const folder = page.path === '/' ? '' : page.path.slice(0, page.path.lastIndexOf('/'));
  const stem = page.path === '/' ? 'home' : page.path.split('/').at(-1)!;
  let n = 1;
  do {
    copy.path = `${folder}/${stem}-copy${n > 1 ? '-' + n : ''}`;
    n++;
  } while ([...site.pages, ...site.collections].some((p) => p.path === copy.path));
  const source = effectivePage(site, page);
  copy.blocks = freshBlocks(source.blocks);
  copy.frame = structuredClone(source.frame);
  copy.templateId = '';
  const old = walkBlocks(source.blocks),
    next = walkBlocks(copy.blocks),
    map = Object.fromEntries(old.map((b, i) => [b.id, next[i].id]));
  copy.formatLink = { parentId: page.id, map, fragments: [] };
  if (copy.presentation?.blockId)
    copy.presentation.blockId = map[copy.presentation.blockId] || copy.presentation.blockId;
  return copy;
}
export type FormatChoice = { pageId: string; units: string[]; independent?: boolean };
export type FormatImpact = { pageId: string; title: string; parentId: string; units: FormatUnit[] };
function inheritedComponentId(pageId: string, sourceId: string) {
  function hash(value: string) {
    let h = 14695981039346656037n;
    for (const c of value) {
      h ^= BigInt(c.codePointAt(0)!);
      h = BigInt.asUintN(64, h * 1099511628211n);
    }
    return h.toString(16).padStart(16, '0');
  }
  return 'part-' + hash(pageId + '|' + sourceId) + '-' + hash(sourceId + '|' + pageId + '|format');
}
function applyToChild(
  after: SitePage,
  child: SitePage,
  units: FormatUnit[],
  choice: FormatChoice,
): SitePage {
  const copy = structuredClone(child),
    link = copy.formatLink!;
  if (choice.independent) {
    delete copy.formatLink;
    return copy;
  }
  const accept = new Set(choice.units),
    records = new Map(flatten(copy.blocks).map((n) => [n.block.id, n]));
  const parentNext = new Map(flatten(after.blocks).map((n) => [n.block.id, n]));
  const localContent = new Set(
    designNodes(after.blocks)
      .filter((n) => n.content)
      .map((n) => n.block.id),
  );
  for (const u of units) if (!accept.has(u.id)) link.fragments.push(u.id);
  link.fragments = [...new Set(link.fragments)];
  // Allocate all new identities before remapping references between added components.
  for (const u of units)
    if (accept.has(u.id) && u.change === 'added')
      link.map[u.id] = inheritedComponentId(copy.id, u.id);
  for (const u of units) {
    if (!accept.has(u.id)) continue;
    if (u.id === '@frame') {
      copy.frame = structuredClone(after.frame);
      copy.templateId = after.templateId;
      continue;
    }
    const local = link.map[u.id],
      source = parentNext.get(u.id),
      existing = records.get(local);
    if (!source) {
      records.delete(local);
      delete link.map[u.id];
      continue;
    }
    if (!local) continue;
    const b = structuredClone(source.block);
    b.id = local;
    b.children = [];
    if (existing) {
      for (const k of ['title', 'text', 'href', 'imageUrl', 'collectionId', 'feature'] as const)
        Object.assign(b, { [k]: existing.block[k] });
      for (const k of contentSettings) {
        delete (b.settings as Record<string, unknown>)[k];
        if (k in existing.block.settings)
          (b.settings as Record<string, unknown>)[k] = structuredClone(
            (existing.block.settings as Record<string, unknown>)[k],
          );
      }
    }
    if (b.settings.targetId)
      b.settings.targetId = link.map[b.settings.targetId] || b.settings.targetId;
    records.set(local, {
      block: b,
      parent:
        existing && localContent.has(u.id)
          ? existing.parent
          : source.parent
            ? link.map[source.parent] || null
            : null,
      order: existing && localContent.has(u.id) ? existing.order : source.order,
    });
  }
  // A kept local exception survives even if its former parent was removed.
  for (const n of records.values()) if (n.parent && !records.has(n.parent)) n.parent = null;
  const nodes = [...records.values()];
  const build = (parent: string | null, seen: Set<string>): SiteBlock[] =>
    nodes
      .filter((n) => n.parent === parent)
      .sort((a, b) => a.order - b.order)
      .map((n) => {
        if (seen.has(n.block.id)) throw Error('A format update would create a component cycle');
        return { ...n.block, children: build(n.block.id, new Set([...seen, n.block.id])) };
      });
  copy.blocks = build(null, new Set());
  // Never retain a link pointing at a block that was removed in both pages.
  for (const [key, value] of Object.entries(link.map))
    if (!records.has(value) && !link.fragments.includes(key)) delete link.map[key];
  return copy;
}
/** Plan and apply an entire inheritance graph, top-down, with explicit local exceptions. */
export function reviewFormats(
  before: SiteDefinition,
  proposed: SiteDefinition,
  choices: FormatChoice[] = [],
  collect = true,
): { site: SiteDefinition; impacts: FormatImpact[] } {
  const next = structuredClone(proposed),
    impacts: FormatImpact[] = [];
  const original = new Map(before.pages.map((p) => [p.id, p]));
  for (const page of next.pages) {
    const old = original.get(page.id),
      link = page.formatLink;
    if (!old || !link || old.formatLink?.parentId !== link.parentId) continue;
    const local = changedFormat(old, page);
    for (const unit of local) {
      const source =
        unit.id === '@frame'
          ? '@frame'
          : Object.keys(link.map).find((k) => link.map[k] === unit.id);
      if (source) link.fragments = [...new Set([...link.fragments, source])];
    }
  }
  const visited = new Set<string>();
  function visit(parent: SitePage) {
    if (visited.has(parent.id)) return;
    visited.add(parent.id);
    const prior = original.get(parent.id);
    if (!prior) return;
    const effective = effectivePage(next, parent);
    const changes = changedFormat(effectivePage(before, prior), effective);
    for (let i = 0; i < next.pages.length; i++) {
      const child = next.pages[i];
      if (child.formatLink?.parentId !== parent.id) continue;
      const units = changes.filter((u) => !child.formatLink!.fragments.includes(u.id));
      if (units.length) {
        impacts.push({ pageId: child.id, title: child.title, parentId: parent.id, units });
        const choice = choices.find((c) => c.pageId === child.id) || {
          pageId: child.id,
          units: collect ? units.map((u) => u.id) : [],
        };
        next.pages[i] = applyToChild(effective, child, units, choice);
      }
      visit(next.pages[i]);
    }
  }
  for (const p of next.pages) if (!p.formatLink) visit(p);
  return { site: reconcilePagePresentations(next), impacts };
}
export function detachPage(site: SiteDefinition, id: string) {
  const next = structuredClone(site),
    page = next.pages.find((p) => p.id === id);
  if (page) delete page.formatLink;
  return next;
}
export function detachComponent(page: SitePage, localId: string) {
  const copy = structuredClone(page),
    link = copy.formatLink;
  if (link)
    for (const [source, target] of Object.entries(link.map))
      if (target === localId) link.fragments = [...new Set([...link.fragments, source])];
  return copy;
}

export function restoreFormat(site: SiteDefinition, page: SitePage, ids?: string[]): SitePage {
  const link = page.formatLink,
    parent = link && site.pages.find((p) => p.id === link.parentId);
  if (!link || !parent) return page;
  const source = effectivePage(site, parent),
    all = walkBlocks(source.blocks);
  const units: FormatUnit[] = [
    { id: '@frame', label: 'Page frame', change: 'changed' },
    ...all.map((b) => ({
      id: b.id,
      label: b.title || b.kind,
      change: (link.map[b.id] ? 'changed' : 'added') as FormatUnit['change'],
    })),
  ];
  const selected = ids || units.map((u) => u.id),
    copy = structuredClone(page);
  copy.formatLink!.fragments = link.fragments.filter((id) => !selected.includes(id));
  return applyToChild(
    source,
    copy,
    units.filter((u) => selected.includes(u.id)),
    { pageId: page.id, units: selected },
  );
}
export function linkPageFormat(site: SiteDefinition, page: SitePage, parent: SitePage): SitePage {
  const target = structuredClone(page),
    source = effectivePage(site, parent),
    local = walkBlocks(target.blocks),
    used = new Set<string>();
  const map: Record<string, string> = {};
  for (const block of walkBlocks(source.blocks)) {
    const match = local.find((b) => b.kind === block.kind && !used.has(b.id));
    if (match) {
      map[block.id] = match.id;
      used.add(match.id);
    }
  }
  target.formatLink = { parentId: parent.id, map, fragments: [] };
  return restoreFormat(
    { ...site, pages: site.pages.map((p) => (p.id === target.id ? target : p)) },
    target,
  );
}
