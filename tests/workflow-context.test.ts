import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseLibraryLocation,
  libraryLocationHref,
  parseLibraryReturn,
  rememberLibraryReturn,
  readLibraryReturn,
  clearLibraryReturn,
  libraryReturnChanged,
} from '../lib/library-navigation';
import { addDocumentPage, canNestDocumentPage } from '../lib/page-creation';
import { blankSite, siteSchema, newBlock } from '../lib/site-builder';
import { captureSnippet, linkedInstance, expandSnippets } from '../lib/site-library';
import { renamePage, removePage } from '../lib/page-navigation';

test('library URLs retain filtered views and code-preview selection with bounded safe return locations', () => {
  const state = {
    view: 'all' as const,
    folder: 'Travel & keepsakes',
    query: 'winter notes',
    sort: 'name' as const,
  };
  const href = libraryLocationHref(state, '?interfaceRevision=8');
  assert.deepEqual(parseLibraryLocation(href.split('?')[1]), state);
  assert.equal(new URLSearchParams(href.split('?')[1]).get('interfaceRevision'), '8');
  assert.deepEqual(parseLibraryLocation('?view=recent'), {
    view: 'recent',
    folder: '',
    query: '',
    sort: 'opened',
  });
  assert.equal(
    parseLibraryLocation('?view=invalid&sort=bad&q=' + 'x'.repeat(1000)).query.length,
    200,
  );
  for (const href of [
    'https://evil.invalid/',
    '//evil.invalid/',
    '/studio/sites?site=other',
    '/studio-other',
  ])
    assert.equal(parseLibraryReturn({ href, scroll: 10 }), null);
  assert.equal(parseLibraryReturn({ href: '/studio', scroll: NaN }), null);
  assert.deepEqual(
    parseLibraryReturn({ href: '/studio?view=starred', scroll: 10, documentId: 'my-notebook' }),
    { href: '/studio?view=starred', scroll: 10, documentId: 'my-notebook' },
  );
});
test('library return context remains current and clears at sign-out even when storage writes fail', () => {
  const storageDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage'),
    windowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const events = new EventTarget();
  let changes = 0;
  events.addEventListener(libraryReturnChanged, () => changes++);
  Object.defineProperty(globalThis, 'window', { configurable: true, value: events });
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: () => JSON.stringify({ href: '/studio?folder=Old', scroll: 0 }),
      setItem: () => {
        throw Error('Storage is full');
      },
      removeItem: () => {
        throw Error('Storage is blocked');
      },
    },
  });
  try {
    const value = { href: '/studio?folder=Current', scroll: 100 };
    rememberLibraryReturn(value);
    assert.deepEqual(readLibraryReturn(), value);
    clearLibraryReturn();
    assert.equal(readLibraryReturn(), null);
    assert.equal(changes, 2);
  } finally {
    if (storageDescriptor) Object.defineProperty(globalThis, 'sessionStorage', storageDescriptor);
    else Reflect.deleteProperty(globalThis, 'sessionStorage');
    if (windowDescriptor) Object.defineProperty(globalThis, 'window', windowDescriptor);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
test('named page creation chooses readable unique addresses, respects nesting and records menu intent atomically', () => {
  const site = blankSite('notes', 'Notes'),
    before = structuredClone(site);
  const first = addDocumentPage(site, { name: 'Café memories', inMenu: true });
  assert.equal(first.page.path, '/cafe-memories');
  assert.equal(first.site.navigation.at(-1)?.label, 'Café memories');
  const second = addDocumentPage(first.site, { name: 'Café memories' });
  assert.equal(second.page.path, '/cafe-memories-2');
  const child = addDocumentPage(second.site, { name: 'A rainy day', parentId: first.page.id });
  assert.equal(child.page.path, '/cafe-memories/a-rainy-day');
  assert.equal(siteSchema.safeParse(child.site).success, true);
  assert.deepEqual(site, before);
  assert.notEqual(addDocumentPage(site, { name: 'Studio' }).page.path, '/studio');
  assert.throws(() => addDocumentPage(site, { name: '', parentId: '' }), /name/);
  assert.throws(
    () => addDocumentPage(site, { name: 'Lost parent', parentId: 'missing' }),
    /parent/,
  );
  const section = { ...site.pages[0], id: 'journal', path: '/journal' };
  const sectionSite = { ...site, pages: [...site.pages, section] };
  assert.equal(canNestDocumentPage(sectionSite, '/journal'), false);
  assert.throws(
    () => addDocumentPage(sectionSite, { name: 'A child', parentId: 'journal' }),
    /child addresses/,
  );
});
test('starting from a page copies content and linked formatting without mutating the source or publication', () => {
  const site = blankSite('copies', 'Copies');
  site.pages[0].blocks = [{ ...newBlock('heading'), title: 'Keep these words' }];
  const result = addDocumentPage(site, { name: 'Another chapter', copyId: site.pages[0].id });
  assert.equal(result.page.blocks[0].title, 'Keep these words');
  assert.notEqual(result.page.blocks[0].id, site.pages[0].blocks[0].id);
  assert.equal(result.page.formatLink?.parentId, site.pages[0].id);
  assert.equal(site.pages.length, 1);
  assert.equal(siteSchema.safeParse(result.site).success, true);
});
test('page address changes preserve immutable nested designs, defaults and per-instance link inputs', () => {
  const site = addDocumentPage(blankSite('linked-pages', 'Linked pages'), { name: 'Article' }).site;
  const target = site.pages[1];
  const button = captureSnippet(
    { ...newBlock('button'), title: 'Earlier', href: target.path, settings: { pageId: target.id } },
    'Reusable link',
  );
  button.versions[0].inputs.push({
    id: 'destination',
    label: 'Destination',
    property: 'href',
    targetId: button.versions[0].root.id,
  });
  button.versions.push({ ...structuredClone(button.versions[0]), version: 2 });
  button.versions[1].root.title = 'Latest';
  const nested = captureSnippet(
    { ...newBlock('layout'), children: [linkedInstance(button, 1)] },
    'Nested link',
  );
  const untouched = captureSnippet(newBlock('heading'), 'Unrelated');
  site.snippets.push(button, nested, untouched);
  const instance = linkedInstance(button, 1);
  instance.settings.overrides = { destination: target.path };
  site.pages[0].blocks = [
    instance,
    linkedInstance(nested),
    { ...newBlock('markdown'), text: `A [link](${target.path}) and ![image](/photo).` },
  ];
  const before = structuredClone(site);
  const changed = renamePage(site, target.id, '/renamed');
  assert.deepEqual(site, before);
  for (const snippet of before.snippets)
    for (const version of snippet.versions)
      assert.deepEqual(
        changed.snippets
          .find((s) => s.id === snippet.id)!
          .versions.find((v) => v.version === version.version),
        version,
      );
  assert.equal(changed.snippets[0].versions.at(-1)!.root.title, 'Latest');
  assert.deepEqual(changed.snippets[2], untouched);
  const expanded = expandSnippets(changed, changed.pages[0].blocks);
  assert.equal(expanded[0].href, '/renamed');
  assert.equal(expanded[1].children[0].href, '/renamed');
  assert.match(expanded[2].text, /\[link\]\(\/renamed\)/);
  const removed = removePage(changed, target.id);
  assert.deepEqual(
    removed.snippets[0].versions.slice(0, changed.snippets[0].versions.length),
    changed.snippets[0].versions,
  );
  assert.equal(expandSnippets(removed, removed.pages[0].blocks)[0].href, '');
  assert.equal(
    expandSnippets(removed, removed.pages[0].blocks)[1].children[0].settings.pageId,
    undefined,
  );
  assert.equal(removed.pages[0].blocks[2].text, 'A link and ![image](/photo).');
  assert.equal(siteSchema.safeParse(removed).success, true);
  const stale = structuredClone(removed);
  stale.pages[0].blocks[0].settings.snippetVersion = 1;
  assert.equal(siteSchema.safeParse(stale).success, false);
  assert.throws(() => renamePage(site, target.id, '/'), /address/);
  assert.throws(() => renamePage(site, target.id, '/studio'), /address/);
  site.collections.push({
    id: 'catalogue',
    name: 'Catalogue',
    path: '/catalogue',
    description: '',
    templateId: '',
    fields: [],
    items: [],
  });
  assert.throws(() => renamePage(site, target.id, '/catalogue/hidden'), /owns its child addresses/);
});
