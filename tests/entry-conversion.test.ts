import test from 'node:test';
import assert from 'node:assert/strict';
import { copyWritingAs } from '../lib/entry-conversion';
import { resourcePresets } from '../lib/records';
test('converting a saved note copies compatible content without modifying the original or inventing publication state', () => {
  const from = structuredClone(resourcePresets.find((p) => p.id === 'music-review')!.definition);
  const to = structuredClone(resourcePresets.find((p) => p.id === 'film-ranked')!.definition);
  from.fields.push({ id: 'shared', label: 'Shared', type: 'text', required: false });
  to.fields.push({ id: 'shared', label: 'Shared', type: 'text', required: false });
  const original = {
    title: 'A captured thought',
    body: 'Original writing',
    values: { artist: 'An artist', shared: 'Keep this', lyrics: 'Lyrics' },
  };
  const result = copyWritingAs(original, from, to);
  assert.deepEqual(result.values, { shared: 'Keep this' });
  assert.equal(result.body, original.body);
  assert.notEqual(result.values, original.values);
  assert.equal(original.values.artist, 'An artist');
  assert.equal('status' in result, false);
});
test('catalogue provenance survives compatible legacy formats and respects an explicit no-catalogue choice', () => {
  const source = structuredClone(resourcePresets.find((p) => p.id === 'music-review')!.definition);
  const legacy = structuredClone(source);
  delete legacy.lookup;
  const original = {
    title: 'Song',
    body: 'Review',
    values: { artist: 'Artist' },
    catalog: {
      kind: 'music' as const,
      provider: 'apple' as const,
      externalId: 'track',
      url: 'https://example.com/song',
      credit: 'Artist',
    },
  };
  assert.equal(copyWritingAs(original, source, legacy).catalog?.externalId, 'track');
  assert.equal(copyWritingAs(original, source, { ...legacy, lookup: 'none' }).catalog, undefined);
});
