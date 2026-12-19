import type { CSSProperties } from 'react';
import { expandSnippets } from './site-library';
import type { SiteBlock, SiteDefinition } from './site-builder';
export type ObjectSize = {
  width: number;
  widthPx?: number;
  height?: number;
  offset?: number;
  top?: number;
};
export const resizeHandles = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;
export type ResizeHandle = (typeof resizeHandles)[number];
export type ResizeStart = { size?: ObjectSize; width: number; height: number };
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
/** Pointer deltas and dimensions are in the canvas document's CSS pixels, before preview scaling. */
export function resizedObject(
  start: ResizeStart,
  handle: ResizeHandle,
  dx: number,
  dy: number,
  aspect = false,
): ObjectSize {
  const size = start.size,
    base = start.width / ((size?.width || 100) / 100),
    left = ((size?.offset || 0) * base) / 100,
    top = size?.top || 0;
  let w = start.width,
    h = start.height;
  if (handle.includes('e')) w += dx;
  if (handle.includes('w')) w -= dx;
  if (handle.includes('s')) h += dy;
  if (handle.includes('n')) h -= dy;
  if (aspect && handle.length === 2) {
    const scale =
      Math.abs(w / start.width - 1) >= Math.abs(h / start.height - 1)
        ? w / start.width
        : h / start.height;
    w = start.width * scale;
    h = start.height * scale;
  }
  w = clamp(w, base * 0.05, handle.includes('w') ? left + start.width : base - left);
  h = clamp(h, 32, 2400);
  const offset = handle.includes('w') ? left + start.width - w : left;
  const nextTop = handle.includes('n') ? clamp(top + start.height - h, 0, 2400) : top;
  if (handle.includes('n')) h = clamp(top + start.height - nextTop, 32, 2400);
  const result: ObjectSize = {
    width: Math.round((w / base) * 10000) / 100,
    ...(size?.widthPx !== undefined ? { widthPx: Math.max(16, Math.round(w)) } : {}),
    offset: Math.round((offset / base) * 10000) / 100,
    top: Math.round(nextTop),
  };
  // Side handles reflow text without freezing its automatic height.
  if (
    handle.includes('n') ||
    handle.includes('s') ||
    size?.height !== undefined ||
    (aspect && handle.length === 2)
  )
    result.height = Math.round(h);
  return result;
}
export type ResizeMember = {
  id: string;
  width: number;
  height: number;
  right: number;
  bottom: number;
  size?: ObjectSize;
};
/** A frame owns its bounds; unselected content retains its own size. */
export function resizedGroup(
  start: ResizeStart,
  handle: ResizeHandle,
  dx: number,
  dy: number,
  members: ResizeMember[],
  selected: readonly string[],
  aspect = false,
) {
  const size = resizedObject(start, handle, dx, dy, aspect);
  const fixed = members.filter((c) => !selected.includes(c.id));
  const base = start.width / ((start.size?.width || 100) / 100);
  size.width = Math.min(
    100 - (size.offset || 0),
    Math.max(size.width, (Math.max(16, ...fixed.map((c) => c.right + 4)) / base) * 100),
  );
  const width = (size.width / 100) * base;
  if (size.widthPx !== undefined) size.widthPx = Math.round(width);
  if (size.height !== undefined)
    size.height = Math.max(size.height, ...fixed.map((c) => Math.ceil(c.bottom + 4)));
  const related: Record<string, ObjectSize> = {};
  for (const child of members) {
    const together = selected.includes(child.id);
    related[child.id] = {
      ...child.size,
      width: Math.min(child.size?.width || 100, 100 - (child.size?.offset || 0)),
      widthPx: Math.max(16, child.width * (together ? width / start.width : 1)),
      ...(together && child.size?.height !== undefined && size.height !== undefined
        ? { height: Math.round((child.height * size.height) / start.height) }
        : {}),
    };
  }
  return { size, related };
}
export function objectStyle(block: Pick<SiteBlock, 'settings'>): CSSProperties {
  const s = block.settings.sizing;
  if (!s) return {};
  return {
    width: s.widthPx !== undefined ? s.widthPx + 'px' : s.width + '%',
    height: s.height === undefined ? undefined : s.height + 'px',
    marginInlineStart: (s.offset || 0) + '%',
    marginBlockStart: (s.top || 0) + 'px',
    maxWidth: '100%',
    minWidth: 0,
  };
}

export function objectSizing(block: SiteBlock, site: Pick<SiteDefinition, 'snippets'>) {
  if (block.kind !== 'instance') return block.settings.sizing;
  try {
    return expandSnippets(site, [block])[0]?.settings.sizing;
  } catch {
    return block.settings.sizing;
  }
}
