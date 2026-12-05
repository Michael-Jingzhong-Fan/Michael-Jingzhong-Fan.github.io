import test from 'node:test';
import assert from 'node:assert/strict';
import { documentHref, libraryDocuments, type LibraryDocument } from '../lib/document-library';
const item = (id: string, extra: Partial<LibraryDocument> = {}): LibraryDocument => ({
  id,
  name: id,
  description: '',
  pageCount: 1,
  sourceCount: 0,
  revision: 1,
  publishedRevision: null,
  updatedAt: '2026-12-01T00:00:00Z',
  openedAt: null,
  starred: false,
  folder: '',
  archived: false,
  resume: { pageId: 'home', pagePath: '/', mode: 'content' },
  ...extra,
});
test('library views organise independently of publication and do not mutate their input', () => {
  const items = [
    item('b', { starred: true, folder: 'Travel', description: 'Winter walks' }),
    item('a', { openedAt: '2026-12-02T00:00:00Z' }),
    item('c', { archived: true, publishedRevision: 1 }),
  ];
  const before = structuredClone(items);
  assert.deepEqual(
    libraryDocuments(items, {}).map((d) => d.id),
    ['a', 'b'],
  );
  assert.deepEqual(
    libraryDocuments(items, { view: 'recent' }).map((d) => d.id),
    ['a'],
  );
  assert.deepEqual(
    libraryDocuments(items, { view: 'starred' }).map((d) => d.id),
    ['b'],
  );
  assert.deepEqual(
    libraryDocuments(items, { view: 'archived' }).map((d) => d.id),
    ['c'],
  );
  assert.deepEqual(
    libraryDocuments(items, { folder: 'Travel', query: 'WALKS winter' }).map((d) => d.id),
    ['b'],
  );
  assert.deepEqual(libraryDocuments(items, { folder: 'Travel', query: 'summer' }), []);
  assert.deepEqual(items, before);
});
test('explicit sorting wins over view defaults and editor links preserve nested pages', () => {
  const items = [
    item('a', { openedAt: '2026-12-03T00:00:00Z' }),
    item('z', { openedAt: '2026-12-04T00:00:00Z' }),
  ];
  assert.deepEqual(
    libraryDocuments(items, { view: 'recent', sort: 'opened' }).map((d) => d.id),
    ['z', 'a'],
  );
  assert.deepEqual(
    libraryDocuments(items, { view: 'recent', sort: 'name' }).map((d) => d.id),
    ['a', 'z'],
  );
  const doc = item('music', {
    resume: { pageId: 'song', pagePath: '/reviews/a-song', mode: 'layout' },
  });
  const url = new URL(documentHref(doc), 'https://example.com');
  assert.equal(url.pathname, '/studio/sites');
  assert.equal(url.searchParams.get('page'), '/reviews/a-song');
  assert.equal(url.searchParams.get('editor'), 'layout');
  assert.equal(url.searchParams.get('tool'), 'design');
  assert.equal(new URL(documentHref(doc, 'pages'), url).searchParams.has('editor'), false);
});
