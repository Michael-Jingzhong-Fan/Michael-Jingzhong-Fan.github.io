import test from 'node:test';
import assert from 'node:assert/strict';
import { resourcePresets, validateRecord } from '../lib/records';
import { catalogueKind } from '../lib/catalogue-kind';
import { buildExampleSite, exampleGroups, examplePages } from '../lib/template-examples';
import { siteSchema } from '../lib/site-builder';
test('section presets configure lookup once and reject linked entries of another type', () => {
  for (const [id, kind] of [
    ['film-ranked', 'film'],
    ['music-review', 'music'],
    ['coding-problems', 'problem'],
    ['journal-blog', 'none'],
    ['recipe-blog', 'none'],
  ]) {
    const resource = resourcePresets.find((p) => p.id === id)!.definition;
    assert.equal(catalogueKind(resource), kind);
  }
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
test('mixed blog embeds point at single original entries, and example groups cover each page once', () => {
  const kit = buildExampleSite('mixed-test');
  assert.ok(siteSchema.safeParse(kit.site).success);
  const paths = exampleGroups.flatMap((g) => g.paths);
  assert.equal(new Set(paths).size, paths.length);
  assert.deepEqual([...paths].sort(), examplePages.map((p) => p[0]).sort());
  const blog = kit.site.pages.find((p) => p.path === '/mixed-journal')!;
  assert.equal(blog.blocks.filter((b) => b.kind === 'page-embed').length, 3);
  for (const path of ['/film-note', '/song-note', '/recipe-note']) {
    const block = kit.site.pages
      .find((p) => p.path === path)!
      .blocks.find((b) => b.kind === 'records')!;
    const source = kit.resources.find((r) => r.id === block.settings.resourceId)!;
    assert.equal(block.settings.recordId, source.recordIds[0]);
  }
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
