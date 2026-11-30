import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resourceDefinition, validateRecord, resourcePresets } from '../lib/records';
import { csvRecords } from '../lib/source-import';
import { providerFrame } from '../lib/provider-embed';
import { blankSite, newBlock } from '../lib/site-builder';
import { captureSnippet } from '../lib/site-library';
import { exportLibrary, installLibrary, reviewLibrary } from '../lib/library-packs';
test('Rust and TypeScript share application record contracts', () => {
  const cases = JSON.parse(readFileSync('tests/fixtures/app-record-cases.json', 'utf8'));
  for (const c of cases) {
    let valid = true;
    try {
      validateRecord(resourceDefinition.parse(c.definition), c.record);
    } catch {
      valid = false;
    }
    assert.equal(valid, c.valid, c.name);
  }
});
test('Letterboxd diary CSV preserves rewatches, typed ratings and quoted review text', () => {
  const films = resourcePresets.find((p) => p.id === 'films')!.definition;
  const rows = csvRecords(
    'Name,Year,Rating,Watched Date,Letterboxd URI,Review\n"A Film",2020,4.5,2026-11-30,https://letterboxd.com/film/example/,"A review, with a comma"\nA Film,2020,3,2026-11-29,https://letterboxd.com/film/example/,Another watch',
    films,
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].values.rating, 4.5);
  assert.equal(rows[0].values.watched, '2026-11-30');
  assert.equal(rows[0].body, 'A review, with a comma');
  assert.notDeepEqual(rows[0], rows[1]);
  assert.throws(() => csvRecords('Name,Rating\nFilm,nope', films));
});
test('external players use fixed provider origins and portable designs disconnect live data', () => {
  assert.match(
    providerFrame('https://soundcloud.com/artist/track')!,
    /^https:\/\/w.soundcloud.com\/player\//,
  );
  for (const url of [
    'javascript:alert(1)',
    'https://evil.test/player',
    'https://open.spotify.com.evil.test/track/test',
    'https://user:secret@soundcloud.com/a/b',
  ])
    assert.equal(providerFrame(url), null);
  const site = blankSite('apps', 'Applications');
  site.snippets = [
    captureSnippet(
      {
        ...newBlock('records'),
        settings: { resourceId: '00000000-0000-4000-8000-000000000001', recordView: 'feed' },
      },
      'Feed',
    ),
  ];
  const pack = exportLibrary(site, site.snippets[0].id);
  assert.equal(reviewLibrary(site, pack).recordViews, 1);
  const copy = installLibrary(blankSite('target', 'Target'), pack);
  assert.equal(copy.snippets[0].versions[0].root.settings.resourceId, undefined);
});
