import test from 'node:test';
import assert from 'node:assert/strict';
import { anchorText, resolveAnchor } from '../lib/text-anchors';
test('anchors follow inserted text and preserve Unicode positions', () => {
  const source = '🎵 intro\nMy chosen verse\nEnd';
  const start = Array.from(source.slice(0, source.indexOf('My chosen'))).length;
  const anchor = anchorText(source, 'lyrics', start, start + 15);
  const result = resolveAnchor('New opening\n' + source, anchor)!;
  assert.equal(
    Array.from('New opening\n' + source)
      .slice(result.start, result.end)
      .join(''),
    'My chosen verse',
  );
  assert.equal(resolveAnchor('This verse was removed', anchor), null);
});
test('ambiguous repeated passages remain unlinked rather than jumping to the wrong verse', () => {
  const anchor = anchorText('chorus', 'lyrics', 0, 6);
  assert.equal(resolveAnchor('chorus chorus', anchor), null);
});
