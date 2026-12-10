import { capabilities } from './capabilities';
import { newBlock, type SiteBlock } from './site-builder';
import { encodeCanvasBlocks, type CanvasData } from './visual-adapter';
import { libraryKind } from './page-design';
import { hasContentSlot } from './content-composition';
import type { MediaKind } from './media-upload';

/** Media compatibility follows the component contract, including custom link thumbnails. */
export function canReplaceCanvasMedia(kind: SiteBlock['kind'], media: MediaKind) {
  return media === 'image'
    ? (capabilities[kind].fields as readonly string[]).includes('imageUrl')
    : kind === media;
}
export type MediaPlacement = { id?: string; position: 'inside' | 'before' | 'after' | 'replace' };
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
  const nodes = encodeCanvasBlocks(blocks);
  if (existing && target.position === 'inside') {
    if (!hasContentSlot({ kind: libraryKind(existing.type), settings: existing.props.settings }))
      throw Error('Choose a section that can contain media.');
    existing.props.children = [...(existing.props.children || []), ...nodes];
  } else if (location) {
    if (libraryKind(existing!.type) === 'navigation') {
      // Navigation rails contain only navigation; media always belongs to page content.
      data.content.push(...nodes);
    } else
      location.items.splice(location.index + (target.position === 'after' ? 1 : 0), 0, ...nodes);
  } else data.content.push(...nodes);
  return { data, selectedId: blocks[0].id };
}
