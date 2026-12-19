import { newBlock, type SiteBlock } from './site-builder';
export function newMagicBox(): SiteBlock {
  return {
    ...newBlock('layout'),
    title: 'Box',
    settings: { columns: 1, gap: 'medium', magicBox: true },
    children: [],
  };
}
/** Content determines an empty box once. Further content composes, preserving the old value. */
export function fillMagicBox(box: SiteBlock, content: SiteBlock): SiteBlock {
  if (
    box.settings.magicBox &&
    !box.children.length &&
    !['image', 'markdown', 'heading', 'audio', 'video', 'page-embed', 'quote'].includes(
      content.kind,
    )
  )
    return {
      ...structuredClone(box),
      settings: { ...box.settings, magicBox: undefined },
      children: [structuredClone(content)],
    };
  if (box.settings.magicBox && !box.children.length) {
    const child = structuredClone(content);
    return {
      ...structuredClone(box),
      title: 'Box',
      settings: {
        ...box.settings,
        magicBox: undefined,
        boxContent: true,
        columns: 1,
        gap: 'small',
      },
      children: [child],
    };
  }
  throw Error('This box already has content.');
}
export function wrapWithContent(block: SiteBlock, content: SiteBlock, textFlow = false): SiteBlock {
  const child = {
    ...structuredClone(block),
    settings: { ...block.settings, sizing: undefined, appearance: undefined },
  };
  return {
    ...newMagicBox(),
    title: 'Section',
    settings: {
      columns: 1,
      gap: 'medium',
      sizing: block.settings.sizing,
      appearance: block.settings.appearance,
      authoringLayer: block.settings.authoringLayer,
      textWrap: block.settings.textWrap,
      ...(textFlow ? { textFlow: true } : {}),
    },
    children: textFlow
      ? [
          {
            ...structuredClone(content),
            settings: { ...content.settings, textWrap: content.settings.textWrap || 'tight' },
          },
          { ...child, settings: { ...child.settings, textWrap: undefined } },
        ]
      : [child, structuredClone(content)],
  };
}
export function pageView(page: { id: string; path: string; title: string }): SiteBlock {
  return {
    ...newBlock('page-embed'),
    title: '',
    href: page.path,
    settings: { pageId: page.id, clickable: true, linkHref: page.path, linkPageId: page.id },
  };
}
