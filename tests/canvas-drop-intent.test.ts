import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canvasDropTarget } from '../lib/canvas-scope';
function fixture(kind: string, linked = false) {
  const parent = (id: string) => (id === 'content' ? 'frame' : 'root');
  function element(id: string, classes: string[], attrs: string[], inset: number) {
    const bounds = {
      left: inset,
      top: inset,
      width: 220 - 2 * inset,
      height: 120 - 2 * inset,
      right: 220 - inset,
      bottom: 120 - inset,
    };
    return {
      dataset: { canvasComponent: id },
      classList: { contains: (c: string) => classes.includes(c) },
      hasAttribute: (a: string) => attrs.includes(a),
      getBoundingClientRect: () => bounds,
      contains: (other: { dataset: { canvasComponent: string } }) =>
        id === other.dataset.canvasComponent || id === 'frame',
    };
  }
  const frame = element(
    'frame',
    ['block-layout'],
    [
      'data-inferred-frame',
      'data-object-container',
      'data-object-receiver',
      ...(linked ? ['data-object-linked'] : []),
    ],
    0,
  );
  const content = element('content', ['block-' + kind], [], 4);
  const doc = {
    querySelectorAll: () => [frame, content],
    querySelector: () => frame,
  } as unknown as Document;
  return { doc, parent };
}
test('content-specific drops reach the single inferred child while box insertion stays in the entered frame scope', () => {
  const { doc, parent } = fixture('image');
  assert.equal(canvasDropTarget(doc, 100, 50, undefined, parent)?.target.id, 'frame');
  assert.deepEqual(canvasDropTarget(doc, 100, 50, undefined, parent, 'page')?.target, {
    id: 'content',
    position: 'inside',
    link: true,
  });
  assert.deepEqual(canvasDropTarget(doc, 100, 50, undefined, parent, 'image')?.target, {
    id: 'content',
    position: 'inside',
  });
  assert.equal(canvasDropTarget(doc, 100, 50, undefined, parent, 'audio')?.target.id, 'frame');
  assert.equal(canvasDropTarget(doc, 1, 50, undefined, parent, 'page')?.target.link, undefined);
});
test('rebinding a linked inferred frame changes its existing link and never adds a nested child link', () => {
  const { doc, parent } = fixture('markdown', true);
  assert.deepEqual(canvasDropTarget(doc, 100, 50, undefined, parent, 'page')?.target, {
    id: 'frame',
    position: 'inside',
    link: true,
  });
});
