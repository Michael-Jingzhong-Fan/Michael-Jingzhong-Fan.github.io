import { canContain } from './capabilities';
import { newBlock, type SiteBlock } from './site-builder';

/** Prebuilt sections stay atomic until an author enters their writing. */
export const composableKinds = ['hero', 'markdown', 'quote', 'callout'] as const;
export function canCompose(
  block: Pick<SiteBlock, 'kind' | 'settings'> & Partial<Pick<SiteBlock, 'title' | 'text'>>,
) {
  return (
    (composableKinds as readonly string[]).includes(block.kind) &&
    !block.settings.composedContent &&
    (block.kind === 'hero' || (!!block.title && !!block.text))
  );
}
export function composeContent(block: SiteBlock) {
  if (!canCompose(block)) return { block, fields: {} as Partial<Record<'title' | 'text', string>> };
  const fields: Partial<Record<'title' | 'text', string>> = {};
  const children: SiteBlock[] = [];
  for (const field of ['title', 'text'] as const) {
    if (!block[field]) continue;
    const child = newBlock(field === 'title' ? 'heading' : 'markdown');
    child.title = field === 'title' ? block.title : '';
    child.text = field === 'text' ? block.text : '';
    child.settings = {
      authoringLayer: 'content',
      ...(field === 'title' && block.kind === 'hero' ? { headingLevel: 1 } : {}),
    };
    fields[field] = child.id;
    children.push(child);
  }
  return {
    block: {
      ...block,
      settings: { ...block.settings, composedContent: true },
      children: [...children, ...block.children],
    },
    fields,
  };
}

export function hasContentSlot(block: Pick<SiteBlock, 'kind' | 'settings'>) {
  return (
    canContain(block.kind) &&
    (!(composableKinds as readonly string[]).includes(block.kind) ||
      !!block.settings.composedContent)
  );
}
