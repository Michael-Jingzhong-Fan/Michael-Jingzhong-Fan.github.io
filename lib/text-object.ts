import type { SiteBlock } from './site-builder';
type TextShape = Pick<SiteBlock, 'kind' | 'settings'> & Partial<Pick<SiteBlock, 'title' | 'text'>>;
/** New writing uses one text value plus a style. Old titled articles retain their composition. */
export function isTextObject(b: TextShape) {
  return (
    !b.settings.composedContent &&
    (b.kind === 'heading' ||
      (['markdown', 'quote', 'callout'].includes(b.kind) && (!b.title || !b.text)))
  );
}
export function textStyle(b: TextShape) {
  return (
    b.settings.textStyle ||
    (b.kind === 'heading'
      ? 'heading'
      : b.kind === 'quote'
        ? 'quote'
        : b.kind === 'callout'
          ? 'highlight'
          : 'body')
  );
}
export function textField(b: TextShape): 'title' | 'text' {
  return b.kind === 'heading' || (!b.text && !!b.title) ? 'title' : 'text';
}
export function textValue(b: TextShape) {
  return b[textField(b)] || '';
}
