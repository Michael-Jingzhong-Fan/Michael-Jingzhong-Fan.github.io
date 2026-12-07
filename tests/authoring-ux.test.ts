import test from 'node:test';
import assert from 'node:assert/strict';
import { resourcePresets, validateRecord } from '../lib/records';
test('section catalogues reject linked entries of another media type', () => {
  const film = resourcePresets.find((p) => p.id === 'film-ranked')!.definition;
  assert.throws(
    () =>
      validateRecord(film, {
        title: 'Wrong type',
        body: '',
        values: {},
        catalog: {
          kind: 'music',
          provider: 'apple',
          externalId: '1',
          url: 'https://music.apple.com/us/album/example/1',
          credit: 'Apple',
        },
      }),
    /configured catalogue/,
  );
});

test('single-entry bindings require a source as well as an entry identity', async () => {
  const { moduleSettings } = await import('../lib/site-modules');
  const recordId = crypto.randomUUID();
  assert.equal(moduleSettings.safeParse({ recordId }).success, false);
  assert.equal(
    moduleSettings.safeParse({ recordId, resourceId: crypto.randomUUID() }).success,
    true,
  );
});
