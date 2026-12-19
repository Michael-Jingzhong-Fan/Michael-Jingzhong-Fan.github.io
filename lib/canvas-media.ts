import { capabilities } from './capabilities';
import { newBlock, type SiteBlock } from './site-builder';
import { fromCanvas, replaceCanvasBlocks, type CanvasData } from './visual-adapter';
import { libraryKind } from './page-design';
import { placeObject, type InsertTarget } from './section-layout';
import type { MediaKind } from './media-upload';

/** Media compatibility follows the component contract, including custom link thumbnails. */
export function canReplaceCanvasMedia(kind: SiteBlock['kind'], media: MediaKind) {
  return media === 'image'
    ? (capabilities[kind].fields as readonly string[]).includes('imageUrl')
    : kind === media;
}
export type MediaPlacement = Pick<InsertTarget, 'id' | 'wrapPosition'> & {
  position: InsertTarget['position'] | 'replace';
};
export type UploadedMedia = { kind: MediaKind; url: string; name: string };
/** Resolve the anchor again at commit time so asynchronous uploads preserve later writing. */
export function placeCanvasMedia(
  input: CanvasData,
  target: MediaPlacement,
  files: UploadedMedia[],
) {
  const data = structuredClone(input);
  let location: { items: typeof data.content; index: number } | undefined;
  function visit(items: typeof data.content) {
    for (let index = 0; index < items.length; index++) {
      if (items[index].props.id === target.id) location = { items, index };
      if (Array.isArray(items[index].props.children)) visit(items[index].props.children);
    }
  }
  visit(data.content);
  for (const edge of ['top', 'left', 'right', 'bottom'])
    if (Array.isArray(data.root.props?.[edge])) visit(data.root.props[edge]);
  if (target.id && !location) throw Error('The drop target was removed. Drop the file again.');
  const existing = location && location.items[location.index];
  if (target.position === 'replace' && existing && files.length === 1) {
    const file = files[0],
      kind = libraryKind(existing.type);
    const compatible = canReplaceCanvasMedia(kind, file.kind);
    if (!compatible) throw Error('This component cannot display that type of media.');
    if (file.kind === 'image') {
      existing.props.imageUrl = file.url;
      if (['links', 'button'].includes(kind))
        existing.props.settings = { ...existing.props.settings, linkPreview: 'custom' };
    } else existing.props.settings = { ...existing.props.settings, [file.kind + 'Url']: file.url };
    return { data, selectedId: existing.props.id as string };
  }
  const blocks = files.map((file) => ({
    ...newBlock(file.kind),
    title: Array.from(file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '))
      .slice(0, 180)
      .join(''),
    ...(file.kind === 'image' ? { imageUrl: file.url } : {}),
    settings: {
      authoringLayer: 'content' as const,
      ...(file.kind === 'image' ? {} : { [file.kind + 'Url']: file.url }),
    },
  }));
  let content = fromCanvas(data);
  let selectedId = blocks[0].id;
  for (const block of blocks) {
    const anchor = target.id;
    const position = target.position === 'replace' ? 'inside' : target.position;
    content = placeObject(content, block, { ...target, id: anchor, position });
    function contains(items: SiteBlock[]): boolean {
      return items.some((b) => b.id === block.id || contains(b.children));
    }
    if (!contains(content) && anchor) selectedId = anchor;
    if (position !== 'inside')
      target = { id: contains(content) ? block.id : anchor, position: 'after' };
  }
  return { data: replaceCanvasBlocks(data, content), selectedId };
}
