import { test } from 'node:test';
import assert from 'node:assert/strict';
import { productCoverage, applicationRecipes } from '../lib/application-recipes';
import { blogKits, buildBlogKit } from '../lib/blog-kits';
import { catalogueAttachment, previewAudio, soundcloudTrack } from '../lib/catalogue';
import { resourceDefinition, resourcePresets, validateRecord } from '../lib/records';
import { selectRecordPlayback } from '../lib/record-playback';
import { cropRectangle } from '../lib/image-crop';
test('every requested application has an honest assessment and a connected starting template', () => {
  const names =
    'TierListMaker,Gmail,Google Meet,SoundCloud,Instagram,Twitter/X,WhatsApp,Pinterest,Hinge,Tinder,BeReal,Letterboxd,Goodreads,Discord,Beli,AniList,Backloggd,Etsy,Eventbrite,Omegle,4chan,DeviantArt,Patreon,Kickstarter,Houseparty,Stack Exchange,Genius,Reddit,Archive of Our Own,Vinted,Goodgame Empire,Torn,IDE,LeetCode,Notion,Figma'.split(
      ',',
    );
  assert.deepEqual(productCoverage.map((r) => r[0]).sort(), names.sort());
  for (const [name, kit, available, gaps] of productCoverage) {
    assert.ok(
      blogKits.some((k) => k.id === kit),
      name,
    );
    assert.ok(available.length && gaps.length, name);
  }
  for (const recipe of applicationRecipes) {
    const kit = buildBlogKit('coverage', 'Test', recipe.id);
    assert.equal(kit.resources.length, recipe.sources.length);
    for (const source of kit.resources) {
      assert.ok(resourceDefinition.safeParse(source.definition).success);
      assert.equal(source.definition.read, 'workspace');
    }
    for (const page of kit.site.pages)
      for (const block of page.blocks)
        if (block.kind === 'records')
          assert.ok(kit.resources.some((r) => r.id === block.settings.resourceId));
  }
});
test('private-room and code-field contracts cannot be made public or mixed with record features', () => {
  const definition = resourcePresets.find((p) => p.id === 'private-chat')!.definition;
  for (const patch of [
    { read: 'public' },
    { scope: 'own' },
    { features: ['discussion'] },
    { fields: [{ id: 'x', label: 'X', type: 'text', required: false }] },
  ])
    assert.equal(resourceDefinition.safeParse({ ...definition, ...patch }).success, false);
  const coding = resourcePresets.find((p) => p.id === 'coding-problems')!.definition;
  assert.ok(resourceDefinition.safeParse(coding).success);
  assert.equal(coding.scope, 'own');
  assert.equal(
    resourceDefinition.safeParse({
      ...coding,
      fields: [{ id: 'code', label: 'Code', type: 'number', required: false, editor: 'cpp' }],
    }).success,
    false,
  );
});
test('catalogue metadata round trips and audio adapters reject arbitrary streaming addresses', () => {
  const catalog = {
    kind: 'music',
    provider: 'apple',
    externalId: '1',
    url: 'https://music.apple.com/example',
    credit: 'Apple',
    playback: { kind: 'preview', url: 'https://audio-ssl.itunes.apple.com/a.m4a' },
  };
  const source = resourcePresets.find((p) => p.id === 'music-review')!.definition;
  assert.deepEqual(
    validateRecord(source, { title: 'Example', body: 'My review', values: {}, catalog }).catalog,
    catalog,
  );
  for (const url of [
    'http://audio-ssl.itunes.apple.com/a.m4a',
    'https://evil.test/a.mp3',
    'https://audio-ssl.itunes.apple.com.evil.test/a.mp3',
  ])
    assert.equal(previewAudio(url), false);
  assert.ok(soundcloudTrack('https://soundcloud.com/artist/track'));
  for (const url of [
    'https://soundcloud.com/artist',
    'https://soundcloud.com/artist/track?secret=x',
    'https://soundcloud.com//artist/track',
  ])
    assert.equal(soundcloudTrack(url), false);
  assert.equal(
    catalogueAttachment.safeParse({
      ...catalog,
      playback: { kind: 'preview', url: 'javascript:alert(1)' },
    }).success,
    false,
  );
});
test('cropping stays inside the image for every supported format, zoom and edge', () => {
  for (const [width, height] of [
    [1, 8192],
    [8192, 1],
    [400, 600],
    [2048, 2048],
  ])
    for (const ratio of [2 / 3, 1, 16 / 9, width / height])
      for (const zoom of [1, 2, 4])
        for (const x of [0, 50, 100])
          for (const y of [0, 50, 100]) {
            const crop = cropRectangle(width, height, ratio, zoom, x, y);
            assert.ok(
              crop.x >= 0 &&
                crop.y >= 0 &&
                crop.x + crop.width <= width + 1e-9 &&
                crop.y + crop.height <= height + 1e-9,
            );
            assert.ok(Math.abs(crop.width / crop.height - ratio) < 1e-8);
          }
  assert.throws(() => cropRectangle(0, 10, 1, 1, 50, 50));
});

test('cards and comments share explicit audio bindings, populated-field selection and linked-playback fallback', () => {
  const resource = {
    ...resourcePresets.find((p) => p.id === 'music-review')!.definition,
    fields: [
      { id: 'original', label: 'Original', type: 'audio' as const, required: false },
      { id: 'alternate', label: 'Alternate', type: 'audio' as const, required: false },
    ],
  };
  const record = {
    title: 'Song',
    body: '',
    values: { original: '', alternate: '/api/assets/00000000-0000-4000-8000-000000000001' },
    catalog: catalogueAttachment.parse({
      kind: 'music',
      provider: 'web',
      externalId: 'track',
      url: 'https://soundcloud.com/artist/track',
      credit: 'SoundCloud',
      playback: { kind: 'soundcloud', url: 'https://soundcloud.com/artist/track' },
    }),
  };
  assert.deepEqual(selectRecordPlayback(resource, record), {
    kind: 'upload',
    url: record.values.alternate,
  });
  assert.equal(selectRecordPlayback(resource, record, { bindings: { audio: 'original' } }), null);
  assert.equal(selectRecordPlayback(resource, record, { bindings: { audio: 'missing' } }), null);
  assert.deepEqual(selectRecordPlayback(resource, { ...record, values: {} }), {
    kind: 'soundcloud',
    url: 'https://soundcloud.com/artist/track',
  });
});
