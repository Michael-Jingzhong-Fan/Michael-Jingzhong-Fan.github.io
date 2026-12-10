import type { SiteBlock } from './site-builder';
import { canContain } from './capabilities';
import { composableKinds } from './content-composition';
const writing = (kind: string) => (composableKinds as readonly string[]).includes(kind);
/** Page-level framing is quiet in Content. Nested sections remain ordinary editable groups. */
export function layoutBackground(block: Pick<SiteBlock, 'kind' | 'settings'>, parentId?: string) {
  if (writing(block.kind)) return false;
  if (block.settings.authoringLayer) return block.settings.authoringLayer === 'layout';
  return (
    block.kind === 'navigation' || ((!parentId || parentId === 'root') && canContain(block.kind))
  );
}
export function layerForInsertion(
  kind: SiteBlock['kind'],
  stage: 'design' | 'content' | 'advanced',
) {
  if (stage === 'content') return 'content';
  if (stage === 'design' && (kind === 'navigation' || (canContain(kind) && !writing(kind))))
    return 'layout';
  // Other design elements retain the existing shared-format contract, while
  // remaining directly editable in Content. Only Content insertions are local.
  return undefined;
}
