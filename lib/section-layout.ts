import { isTextObject } from './text-object';
import { fillMagicBox, wrapWithContent } from './magic-box';
import { newBlock, type SiteBlock } from './site-builder';
import { hasContentSlot, canCompose, composeContent } from './content-composition';
/** Fixed split panes and immutable functional shells are not free-form insertion targets. */
export function acceptsObject(block: Pick<SiteBlock, 'kind' | 'settings'>) {
  return (
    hasContentSlot(block) && !['split-pane', 'instance', 'interface-frame'].includes(block.kind)
  );
}
export type ObjectPatch = Partial<Pick<SiteBlock, 'href' | 'settings'>>;
export type InsertPosition = 'inside' | 'before' | 'after' | 'left' | 'right';
export type InsertTarget = {
  id?: string;
  position: InsertPosition;
  link?: boolean;
  writing?: boolean;
  wrapPosition?: { x: number; y: number };
  dock?: 'top' | 'left' | 'right' | 'bottom';
};
export function insertionPoint(block?: Pick<SiteBlock, 'id' | 'kind' | 'settings'>): InsertTarget {
  if (!block) return { position: 'inside' };
  const inside =
    acceptsObject(block) ||
    isTextObject(block) ||
    canCompose(block) ||
    ['image', 'video', 'audio', 'page-embed'].includes(block.kind);
  return { id: block.id, position: inside ? 'inside' : 'after' };
}
export function newSection(): SiteBlock {
  return {
    ...newBlock('layout'),
    title: 'Section',
    settings: { columns: 1, gap: 'medium' },
    children: [],
  };
}
export function newText(): SiteBlock {
  return {
    ...newBlock('markdown'),
    title: '',
    text: 'Write something…',
    settings: { textStyle: 'body', authoringLayer: 'content' },
  };
}
/** Empty grid tracks disappear while explicitly sized objects keep their own size. */
export function fittedColumns(columns: number | undefined, children: number) {
  return Math.max(1, Math.min(columns || 2, Math.max(1, children)));
}
export function removeObject(input: SiteBlock[], id: string): SiteBlock[] {
  const blocks = structuredClone(input);
  function remove(items: SiteBlock[], parent?: SiteBlock): boolean {
    const index = items.findIndex((item) => item.id === id);
    if (index >= 0) {
      items.splice(index, 1);
      if (parent?.kind === 'layout') {
        if (parent.settings.boxContent && !parent.children.length) {
          parent.settings.magicBox = true;
          delete parent.settings.boxContent;
          delete parent.settings.textFlow;
        }
        parent.settings.columns = fittedColumns(parent.settings.columns, items.length);
        if (parent.settings.columns !== 2) parent.settings.ratio = 'even';
      }
      return true;
    }
    return items.some((item) => remove(item.children, item));
  }
  if (!remove(blocks)) throw Error('The object was removed. Choose another object.');
  return blocks;
}
/** A single tree operation owns insertion, responsive splitting and reparenting. */
export function placeObject(
  input: SiteBlock[],
  block: SiteBlock,
  target: InsertTarget,
  moving = false,
): SiteBlock[] {
  const blocks = moving ? removeObject(input, block.id) : structuredClone(input),
    item = structuredClone(block);
  function find(items: SiteBlock[], id: string): SiteBlock | undefined {
    for (const b of items) {
      if (b.id === id) return b;
      const child = find(b.children, id);
      if (child) return child;
    }
  }
  if (target.writing && item.kind === 'markdown') {
    const anchor = target.id && find(blocks, target.id);
    const existing =
      find(blocks, item.id) ||
      (anchor && anchor.kind === 'markdown' && !anchor.title && !anchor.settings.composedContent
        ? anchor
        : undefined);
    if (existing) {
      existing.text = item.text;
      return blocks;
    }
  }
  function contains(b: SiteBlock, id: string): boolean {
    return b.id === id || b.children.some((c) => contains(c, id));
  }
  if (moving && target.id && contains(item, target.id))
    throw Error('A section cannot be placed inside itself.');
  let found = false;
  function visit(items: SiteBlock[], parent?: SiteBlock): void {
    for (let i = 0; i < items.length; i++) {
      const current = items[i];
      if (current.id === target.id) {
        found = true;
        if (target.position === 'inside') {
          if (current.settings.magicBox && !current.children.length) {
            items[i] = fillMagicBox(current, item);
          } else if (
            !target.writing &&
            isTextObject(current) &&
            parent?.settings.boxContent &&
            !current.settings.clickable
          ) {
            parent.settings.textFlow = true;
            item.settings.textWrap ||= 'tight';
            if (target.wrapPosition) item.settings.wrapPosition = target.wrapPosition;
            items.splice(i, 0, item);
          } else if (!target.writing && isTextObject(current)) {
            items[i] = wrapWithContent(current, item, true);
            if (target.wrapPosition)
              items[i].children[0].settings.wrapPosition = target.wrapPosition;
          } else if (canCompose(current)) {
            const composed = composeContent(current).block;
            composed.children.push(item);
            items[i] = composed;
          } else if (
            target.writing &&
            parent?.settings.boxContent &&
            ['image', 'video', 'audio', 'page-embed'].includes(current.kind)
          ) {
            items.push(item);
          } else if (!acceptsObject(current)) {
            if (
              !['markdown', 'heading', 'image', 'video', 'audio', 'page-embed', 'quote'].includes(
                current.kind,
              )
            )
              throw Error('Choose a section to contain this object.');
            items[i] = wrapWithContent(current, item, false);
          } else if (
            current.settings.boxContent &&
            current.children.length === 1 &&
            isTextObject(current.children[0]) &&
            !current.children[0].settings.clickable &&
            !target.writing
          ) {
            current.settings.textFlow = true;
            item.settings.textWrap ||= 'tight';
            if (target.wrapPosition) item.settings.wrapPosition = target.wrapPosition;
            current.children.unshift(item);
          } else if (current.settings.textFlow) {
            item.settings.textWrap ||= 'tight';
            if (target.wrapPosition) item.settings.wrapPosition = target.wrapPosition;
            current.children.splice(Math.max(0, current.children.length - 1), 0, item);
          } else current.children.push(item);
          return;
        }
        const horizontal = target.position === 'left' || target.position === 'right';
        const first = target.position === 'left' || target.position === 'before';
        const compatible =
          !!parent &&
          (horizontal
            ? parent.kind === 'layout' && (parent.settings.columns || 1) > 1 && items.length < 3
            : parent.kind !== 'layout' || (parent.settings.columns || 1) === 1);
        if (compatible || (!parent && !horizontal)) {
          items.splice(i + (first ? 0 : 1), 0, item);
          if (horizontal && parent) {
            parent.settings.columns = items.length as 1 | 2 | 3;
            if (items.length !== 2) parent.settings.ratio = 'even';
          }
        } else {
          const wrapper = newSection();
          wrapper.settings.columns = horizontal ? 2 : 1;
          wrapper.children = first ? [item, current] : [current, item];
          items.splice(i, 1, wrapper);
        }
        return;
      }
      visit(current.children, current);
      if (found) return;
    }
  }
  if (target.id) {
    visit(blocks);
    if (!found) throw Error('The insertion point was removed. Choose another location.');
  } else blocks.push(item);
  return blocks;
}

/** One geometric decision drives both the visible insertion marker and the committed drop. */
export function dropPosition(
  r: { left: number; top: number; width: number; height: number },
  x: number,
  y: number,
  inside: boolean,
): InsertPosition {
  const horizontal = Math.min(28, r.width * 0.2),
    vertical = Math.min(20, r.height * 0.25);
  const edges: [InsertPosition, number][] = [
    ['left', (x - r.left) / horizontal],
    ['right', (r.left + r.width - x) / horizontal],
    ['before', (y - r.top) / vertical],
    ['after', (r.top + r.height - y) / vertical],
  ];
  const edge = edges.filter(([, distance]) => distance <= 1).sort((a, b) => a[1] - b[1])[0];
  return edge?.[0] || (inside ? 'inside' : y < r.top + r.height / 2 ? 'before' : 'after');
}
