import { z } from 'zod';
import { address } from './contracts';
import type { SitePage, SiteBlock } from './site-builder';
import { walkBlocks } from './site-library';
export const embedModes = ['auto', 'summary', 'component', 'page'] as const;
export function externalPageUrl(raw: string) {
  try {
    const u = new URL(raw);
    return (
      raw.length <= 2000 &&
      u.protocol === 'https:' &&
      !!u.hostname &&
      !u.username &&
      !u.password &&
      !u.port &&
      !/[\s\u0000-\u001f\u007f-\u009f]/.test(raw)
    );
  } catch {
    return false;
  }
}
export const pagePresentation = z.strictObject({
  mode: z.enum([...embedModes, 'link']),
  blockId: address.optional(),
});
export function presentationBlocks(
  page: SitePage,
  blocks: SiteBlock[],
  requested: (typeof embedModes)[number] = 'auto',
) {
  const preference = page.presentation;
  if (preference?.mode === 'link') return { mode: 'link' as const, blocks: [] };
  const mode = requested === 'auto' ? preference?.mode || 'auto' : requested;
  if (mode === 'summary') return { mode, blocks: [] };
  if (mode === 'page') return { mode, blocks };
  const flat = walkBlocks(blocks);
  const selected = preference?.blockId ? flat.find((b) => b.id === preference.blockId) : undefined;
  const appropriate =
    selected ||
    flat.find((b) =>
      [
        'editor-workspace',
        'text-editor',
        'desktop',
        'records',
        'game',
        'collection',
        'image',
        'video',
        'audio',
        'spreadsheet',
      ].includes(b.kind),
    ) ||
    flat.find((b) => b.kind === 'markdown');
  return appropriate
    ? { mode: 'component' as const, blocks: [appropriate] }
    : { mode: 'summary' as const, blocks: [] };
}
export function namespaceBlocks(
  blocks: SiteBlock[],
  prefix: string,
  keepFrame = false,
): SiteBlock[] {
  const copy = structuredClone(blocks),
    ids = new Map(walkBlocks(copy).map((b) => [b.id, `${prefix}::${b.id}`]));
  for (const b of walkBlocks(copy)) {
    b.id = ids.get(b.id)!;
    if (b.settings.targetId && ids.has(b.settings.targetId))
      b.settings.targetId = ids.get(b.settings.targetId);
    if (b.href.startsWith('#') && ids.has(b.href.slice(1))) b.href = '#' + ids.get(b.href.slice(1));
    // Frame navigation belongs to the containing page; embedded menus remain in flow.
    if (!keepFrame && b.kind === 'navigation') b.settings.navigationEdge = 'flow';
  }
  return copy;
}
