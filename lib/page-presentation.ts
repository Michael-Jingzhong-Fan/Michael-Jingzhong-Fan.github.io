import { z } from 'zod';
import { address } from './contracts';
import type { SiteDefinition, SitePage, SiteBlock } from './site-builder';
import { walkBlocks } from './site-library';
export const embedModes = ['auto', 'summary', 'component', 'page'] as const;
export const pagePresentationLabels = {
  auto: 'Automatic',
  summary: 'Title, introduction & image',
  component: 'A representative part',
  page: 'Whole page',
  link: 'Link only',
} as const;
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
  const flat = walkBlocks(blocks.filter((b) => !b.settings.siteHeader));
  const selected = preference?.blockId ? flat.find((b) => b.id === preference.blockId) : undefined;
  const appropriate =
    selected ||
    flat.find((b) => b.settings.applicationGroup) ||
    flat.find((b) =>
      [
        'telemetry',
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
    flat.find((b) => b.kind === 'hero' && !!b.imageUrl) ||
    flat.find(
      (b) =>
        b.kind === 'layout' &&
        b.children.some(
          (c) =>
            ['markdown', 'heading', 'quote', 'callout'].includes(c.kind) && (c.text || c.title),
        ),
    ) ||
    flat.find((b) => b.kind === 'markdown' && (!!b.text || b.children.length > 0)) ||
    flat.find((b) => b.kind === 'hero');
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
    if (!keepFrame && ['navigation', 'layout'].includes(b.kind)) b.settings.navigationEdge = 'flow';
  }
  return copy;
}

/** One presentation decision for embedded pages and spatial page objects. */
export function pagePreview(
  page: SitePage,
  blocks: SiteBlock[],
  requested: (typeof embedModes)[number] = 'auto',
) {
  const presentation = presentationBlocks(page, blocks, requested);
  const flat = walkBlocks(blocks);
  const chosen = page.presentation?.blockId
    ? flat.find((b) => b.id === page.presentation!.blockId)
    : undefined;
  const candidates =
    presentation.mode === 'link'
      ? []
      : presentation.mode === 'component'
        ? walkBlocks(presentation.blocks)
        : chosen
          ? walkBlocks([chosen])
          : flat;
  return {
    presentation,
    title: page.title,
    description:
      presentation.mode === 'link'
        ? ''
        : page.description ||
          candidates.find(
            (b) =>
              !b.settings.composedContent &&
              b.settings.textStyle !== 'heading' &&
              b.kind !== 'heading' &&
              b.text,
          )?.text ||
          candidates.find((b) => !b.settings.composedContent && b.text)?.text ||
          '',
    imageUrl: candidates.find((b) => b.imageUrl)?.imageUrl || null,
  };
}

/** Reconcile optional display references only on an already-owned mutable draft. */
export function reconcilePagePresentations(site: SiteDefinition) {
  for (const page of site.pages) {
    const id = page.presentation?.blockId;
    if (!id) continue;
    const blocks = [
      ...(site.templates.find((t) => t.id === page.templateId)?.blocks || []),
      ...page.blocks,
    ];
    if (!walkBlocks(blocks).some((b) => b.id === id)) delete page.presentation!.blockId;
  }
  return site;
}
