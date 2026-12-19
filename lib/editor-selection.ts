import type { SiteDefinition } from './site-builder';

/** Drill into a group one level at a time; selecting a sibling stays inside the entered group. */
export function nextCanvasSelection(
  target: string,
  selected: string | undefined,
  parent: (id: string) => string | undefined,
  background: (id: string) => boolean = () => false,
) {
  function path(id: string | undefined) {
    const result: string[] = [],
      seen = new Set<string>();
    while (id && id !== 'root' && !seen.has(id)) {
      seen.add(id);
      result.unshift(id);
      id = parent(id);
    }
    return result.filter((id) => !background(id));
  }
  const destination = path(target),
    current = path(selected);
  let common = 0;
  while (common < destination.length && current[common] === destination[common]) common++;
  return destination[Math.min(common, destination.length - 1)];
}

/** Keep a selected component when moving between a copied page and its shared design. */
export function correspondingSelection(
  site: SiteDefinition,
  from: string,
  to: string,
  selected?: string,
) {
  if (!selected) return undefined;
  const parents = new Map<string, string>();
  let page = site.pages.find((p) => p.id === from),
    id: string | undefined = selected;
  while (page && id && !parents.has(page.id)) {
    parents.set(page.id, id);
    id =
      page.formatLink && Object.entries(page.formatLink.map).find(([, child]) => child === id)?.[0];
    page = page.formatLink && site.pages.find((p) => p.id === page!.formatLink!.parentId);
  }
  page = site.pages.find((p) => p.id === to);
  const steps: Record<string, string>[] = [],
    seen = new Set<string>();
  while (page && !seen.has(page.id)) {
    seen.add(page.id);
    if (parents.has(page.id))
      return steps
        .reverse()
        .reduce<string | undefined>(
          (value, map) => (value ? map[value] : undefined),
          parents.get(page.id),
        );
    if (!page.formatLink) return undefined;
    steps.push(page.formatLink.map);
    page = site.pages.find((p) => p.id === page!.formatLink!.parentId);
  }
}

/** Enter the same writing field when one page has already unpacked a prebuilt section. */
export function correspondingContentSelection(
  site: SiteDefinition,
  from: string,
  to: string,
  selected: string | undefined,
  field: 'title' | 'text',
) {
  const direct = correspondingSelection(site, from, to, selected);
  if (direct || !selected) return direct;
  const source = site.pages.find((p) => p.id === from),
    target = site.pages.find((p) => p.id === to);
  if (!source || !target) return undefined;
  function path(
    blocks: SiteDefinition['pages'][number]['blocks'],
    id: string,
  ): SiteDefinition['pages'][number]['blocks'] | undefined {
    for (const block of blocks) {
      if (block.id === id) return [block];
      const nested = path(block.children, id);
      if (nested) return [block, ...nested];
    }
  }
  function find(
    blocks: SiteDefinition['pages'][number]['blocks'],
    id: string,
  ): SiteDefinition['pages'][number]['blocks'][number] | undefined {
    for (const b of blocks) {
      if (b.id === id) return b;
      const child = find(b.children, id);
      if (child) return child;
    }
  }
  for (const ancestor of (path(source.blocks, selected) || []).slice(0, -1).reverse()) {
    if (!ancestor.settings.composedContent) continue;
    const id = correspondingSelection(site, from, to, ancestor.id);
    const block = id && find(target.blocks, id);
    if (!block) continue;
    if (!block.settings.composedContent) return block.id;
    return block.children.find((b) =>
      field === 'title' ? b.kind === 'heading' : b.kind === 'markdown' && !b.title,
    )?.id;
  }
}

/** Selecting a frame and its descendants is one structural selection, never duplicate content. */
export function selectionRoots(ids: readonly string[], parent: (id: string) => string | undefined) {
  const selected = new Set(ids);
  return [...selected].filter((id) => {
    let above = parent(id);
    const seen = new Set<string>();
    while (above && above !== id && above !== 'root' && !seen.has(above)) {
      if (selected.has(above)) return false;
      seen.add(above);
      above = parent(above);
    }
    return true;
  });
}
