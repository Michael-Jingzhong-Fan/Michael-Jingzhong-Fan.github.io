import test from 'node:test';
import assert from 'node:assert/strict';
import { blankSite, newBlock } from '../lib/site-builder';
import { palaceLayout } from '../lib/palace-layout';
import { documentPalace, spatialDoors, pageDoors, pageTrail } from '../lib/library-palace';
import { componentPropertyFields } from '../lib/editor-properties';
import { capabilityKinds, capabilities } from '../lib/capabilities';
import { libraryLocationHref, parseLibraryLocation } from '../lib/library-navigation';
import type { LibraryDocument } from '../lib/document-library';
import { arrangeWebsite, placeUnarrangedPages } from '../lib/website-palace';
const doc = (id: string, position: number): LibraryDocument => ({
  id,
  name: id,
  description: '',
  palacePosition: position,
  pageCount: 1,
  sourceCount: 0,
  revision: 1,
  publishedRevision: null,
  updatedAt: '2026-12-06T00:00:00Z',
  openedAt: null,
  starred: false,
  archived: false,
  folder: '',
  resume: { pagePath: '/', mode: 'content' },
});
test('document doors keep their identities and coordinates through filtering, sorting, renaming and neighbour deletion', () => {
  const docs = [doc('a', 0), doc('b', 3), doc('c', 10)];
  const original = structuredClone(docs),
    first = documentPalace(docs);
  const object = Object.keys(first.targets).find((id) => first.targets[id] === 'b')!;
  for (const next of [
    [...docs].reverse(),
    [docs[1]],
    [{ ...docs[1], name: 'Another name', folder: 'Moved' }],
    [...docs, doc('new', 11)],
  ]) {
    const view = documentPalace(next);
    assert.equal(view.targets[object], 'b');
    assert.deepEqual(view.layout.placements[object], first.layout.placements[object]);
    assert.ok(palaceLayout.safeParse(view.layout).success);
  }
  assert.deepEqual(docs, original);
});
test('large spatial libraries are bounded by halls without dropping documents or accepting overlapping addresses', () => {
  const docs = Array.from({ length: 1000 }, (_, i) => doc('file-' + i, i));
  const view = documentPalace(docs),
    seen = new Set<string>();
  for (const hall of view.halls) {
    const current = documentPalace(docs, hall);
    assert.ok(current.items.length <= 96);
    assert.ok(current.layout.rooms.length <= 12);
    assert.ok(palaceLayout.safeParse(current.layout).success);
    Object.values(current.targets).forEach((id) => seen.add(id));
  }
  assert.equal(seen.size, 1000);
  assert.ok(
    palaceLayout.safeParse(documentPalace([doc('last', Number.MAX_SAFE_INTEGER)]).layout).success,
  );
  assert.ok(palaceLayout.safeParse(documentPalace([]).layout).success);
  assert.throws(() => documentPalace([doc('a', 1), doc('b', 1)]), /unique/);
  assert.throws(
    () => spatialDoors([{ key: 'a', position: -1, title: 'A', note: '', imageUrl: null }]),
    /safe integers/,
  );
});
test('page doors follow real hierarchy and typed or legacy links, while previews honour the shared embed presentation', () => {
  const site = blankSite('spatial-notes', 'Notes');
  const page = (id: string, path: string) => ({
    ...structuredClone(site.pages[0]),
    id,
    path,
    title: id,
    blocks: [{ ...newBlock('markdown'), text: 'Excerpt for ' + id }],
  });
  site.pages.push(
    page('journal', '/writing'),
    page('chapter', '/writing/chapter'),
    page('elsewhere', '/elsewhere'),
    page('hidden', '/other'),
  );
  site.pages[1].blocks.push(
    { ...newBlock('button'), href: '/elsewhere' },
    { ...newBlock('markdown'), text: 'Read [this](/other#part)' },
    { ...newBlock('button'), settings: { pageId: 'journal' } },
  );
  const before = structuredClone(site);
  const children = pageDoors(site, 'journal');
  assert.deepEqual(
    new Set(Object.values(children.targets)),
    new Set(['chapter', 'elsewhere', 'hidden']),
  );
  assert.equal(
    children.items.find((m) => children.targets[m.id] === 'chapter')!.note,
    'Excerpt for chapter',
  );
  assert.deepEqual(
    pageTrail(site, site.pages[2]).map((p) => p.id),
    [site.pages[0].id, 'journal', 'chapter'],
  );
  assert.deepEqual(site, before);
  assert.equal(pageDoors(site, 'chapter').items.length, 0);
  site.pagePalace = placeUnarrangedPages(arrangeWebsite(site));
  const saved = pageDoors(site, 'journal');
  assert.deepEqual(saved.layout, site.pagePalace.layout);
  assert.ok(saved.items.every((m) => site.pagePalace!.pages[m.id] === saved.targets[m.id]));
});
test('palace navigation is bookmarkable and retains editor trial selection while ordinary list URLs stay compatible', () => {
  const state = {
    view: 'all' as const,
    folder: 'Notes',
    query: '',
    sort: 'modified' as const,
    presentation: 'palace' as const,
    palaceSite: 'my-site',
    palacePage: 'chapter',
    palaceHall: 3,
    palaceRoom: 'room-37',
  };
  const href = libraryLocationHref(state, '?interfaceRevision=4');
  assert.deepEqual(parseLibraryLocation(href.split('?')[1]), state);
  assert.equal(new URL(href, 'https://example.com').searchParams.get('interfaceRevision'), '4');
  assert.ok(!libraryLocationHref({ ...state, presentation: 'list' }).includes('palaceSite'));
  assert.equal(parseLibraryLocation('?display=bad&palaceSite=../escape').palaceSite, undefined);
});
test('every component has a direct layout property route and content fields remain available independently of editing stage', () => {
  for (const kind of capabilityKinds) {
    assert.ok(componentPropertyFields(kind, 'layout').includes('settings'), kind);
    for (const field of capabilities[kind].fields)
      if (['title', 'text', 'imageUrl', 'href'].includes(field))
        assert.ok(componentPropertyFields(kind, 'content').includes(field), `${kind}: ${field}`);
  }
  assert.ok(componentPropertyFields('navigation', 'content').includes('settings'));
  assert.ok(componentPropertyFields('records', 'content').includes('settings'));
  assert.ok(!componentPropertyFields('layout', 'content').includes('settings'));
});
