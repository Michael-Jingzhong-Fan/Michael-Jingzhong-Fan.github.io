import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  acceptsObject,
  insertionPoint,
  newSection,
  newText,
  placeObject,
} from '../lib/section-layout';
import { newBlock, blankSite, siteSchema } from '../lib/site-builder';
import { renamePage, removePage } from '../lib/page-navigation';
import { pageGraph, disconnectPages } from '../lib/page-graph';
import { contentsOutline } from '../lib/page-design';
import { pagePreview } from '../lib/page-presentation';
import { mergeDocument } from '../lib/document-operations';

test('section placement splits responsively, nests, moves without changing identities and rejects cycles without mutation', () => {
  const a = newSection(),
    b = newSection(),
    text = newText();
  a.children = [text];
  const original = JSON.stringify([a]);
  const right = placeObject([a], b, { id: a.id, position: 'right' });
  assert.equal(right[0].settings.columns, 2);
  assert.deepEqual(
    right[0].children.map((b) => b.id),
    [a.id, b.id],
  );
  right[0].settings.ratio = 'sidebar-left';
  const third = newSection();
  const three = placeObject(right, third, { id: b.id, position: 'right' });
  assert.equal(three[0].settings.columns, 3);
  assert.equal(three[0].settings.ratio, 'even');
  const nested = placeObject(three, text, { id: b.id, position: 'inside' }, true);
  assert.equal(nested[0].children[0].children.length, 0);
  assert.equal(nested[0].children[1].children[0].id, text.id);
  const moved = placeObject(nested, third, { id: a.id, position: 'before' }, true);
  assert.deepEqual(
    moved[0].children[0].children.map((b) => b.id),
    [third.id, a.id],
  );
  assert.equal(moved[0].children[0].settings.columns, 1);
  assert.throws(() => placeObject([a], a, { id: text.id, position: 'inside' }, true));
  const extended = placeObject([a], b, { id: text.id, position: 'inside' });
  assert.equal(extended[0].children[0].kind, 'layout');
  assert.equal(extended[0].children[0].children[1].text, text.text);
  assert.equal(extended[0].children[0].children[0].id, b.id);
  assert.throws(() => placeObject([a], b, { id: 'removed', position: 'after' }));
  assert.equal(JSON.stringify([a]), original);
  assert.equal(acceptsObject(newBlock('split-pane')), false);
  assert.deepEqual(insertionPoint(a), { id: a.id, position: 'inside' });
  assert.deepEqual(insertionPoint(text), { id: text.id, position: 'inside' });
  const atomic = newBlock('instance');
  assert.deepEqual(insertionPoint(atomic), { id: atomic.id, position: 'after' });
  const site = blankSite('sections', 'Sections');
  site.pages[0].blocks = moved;
  assert.equal(siteSchema.safeParse(site).success, true);
  const heading = newBlock('heading'),
    body = newText();
  const hero = {
    ...newBlock('hero'),
    settings: { composedContent: true },
    children: [heading, body],
  };
  const reordered = placeObject([hero], heading, { id: body.id, position: 'after' }, true);
  assert.deepEqual(
    reordered[0].children.map((b) => b.id),
    [body.id, heading.id],
  );
});

test('object links are independent of embed sources and survive graph editing, rename, removal and document merge', () => {
  const site = blankSite('objects', 'Objects');
  site.pages[0].blocks = [];
  site.pages.push({
    ...structuredClone(site.pages[0]),
    id: 'notes',
    path: '/notes',
    title: 'Notes',
  });
  const view = {
    ...newBlock('page-embed'),
    href: '/',
    settings: { clickable: true, linkHref: '/notes', linkPageId: 'notes' },
  };
  site.pages[0].blocks = [view];
  assert.equal(siteSchema.safeParse(site).success, true);
  const graph = pageGraph(site);
  assert.equal(graph.edges.find((e) => e.kind === 'link')?.sources[0].field, 'object-link');
  const disconnected = disconnectPages(site, site.pages[0].id, 'notes');
  assert.equal(disconnected.pages[0].blocks[0].href, '/');
  assert.equal(disconnected.pages[0].blocks[0].settings.clickable, false);
  const renamed = renamePage(site, 'notes', '/writing');
  assert.equal(renamed.pages[0].blocks[0].settings.linkHref, '/writing');
  assert.equal(renamed.pages[0].blocks[0].href, '/');
  assert.equal(siteSchema.safeParse(removePage(renamed, 'notes')).success, true);
  const merged = mergeDocument(
    {
      format: 'in-between-content',
      schemaVersion: 1,
      site,
      resources: [],
      links: [],
      palaces: [],
      assets: [],
    },
    blankSite('destination', 'Destination'),
    'imported',
  ).site;
  const imported = merged.pages.find((p) => p.path === '/imported')!.blocks[0];
  assert.equal(imported.settings.linkHref, '/imported/notes');
  assert.equal(
    imported.settings.linkPageId,
    merged.pages.find((p) => p.path === '/imported/notes')!.id,
  );
  assert.equal(imported.href, '/imported');
  view.settings.linkHref = 'javascript:alert(1)';
  assert.equal(siteSchema.safeParse(site).success, false);
  view.settings.linkHref = '/notes';
  view.settings.linkPageId = 'missing';
  assert.equal(siteSchema.safeParse(site).success, false);
});

test('text styles stay atomic while headings participate in contents and page previews retain the assembled section', () => {
  const site = blankSite('writing', 'Writing'),
    section = newSection(),
    heading = newText(),
    body = newText();
  heading.text = 'A real heading';
  heading.settings.textStyle = 'heading';
  body.text = 'The actual introduction.';
  section.children = [heading, body];
  site.pages[0].blocks = [section];
  assert.deepEqual(contentsOutline(site.pages[0].blocks), [
    { id: heading.id, title: 'A real heading' },
  ]);
  const preview = pagePreview(site.pages[0], site.pages[0].blocks);
  assert.equal(preview.presentation.blocks[0].id, section.id);
  assert.equal(preview.description, body.text);
  heading.settings.textStyle = 'body';
  assert.deepEqual(contentsOutline(site.pages[0].blocks), []);
});

test('directional markers use the closest edge and centres distinguish containers from leaves', async () => {
  const { dropPosition } = await import('../lib/section-layout');
  const r = { left: 10, top: 20, width: 300, height: 200 };
  assert.equal(dropPosition(r, 12, 21, true), 'before');
  assert.equal(dropPosition(r, 12, 100, true), 'left');
  assert.equal(dropPosition(r, 309, 100, true), 'right');
  assert.equal(dropPosition(r, 100, 218, true), 'after');
  assert.equal(dropPosition(r, 100, 100, true), 'inside');
  assert.equal(dropPosition(r, 100, 100, false), 'before');
});
test('responsive sizing anchors opposite edges, reflows side-resized text and bounds gestures', async () => {
  const { resizedObject } = await import('../lib/object-sizing');
  assert.deepEqual(resizedObject({ width: 800, height: 200 }, 'e', -400, 0), {
    width: 50,
    offset: 0,
    top: 0,
  });
  assert.deepEqual(resizedObject({ width: 800, height: 200 }, 'w', 200, 0), {
    width: 75,
    offset: 25,
    top: 0,
  });
  assert.deepEqual(resizedObject({ width: 800, height: 200 }, 'n', 0, 50), {
    width: 100,
    offset: 0,
    top: 50,
    height: 150,
  });
  assert.deepEqual(resizedObject({ width: 800, height: 400 }, 'se', -200, 0, true), {
    width: 75,
    height: 300,
    offset: 0,
    top: 0,
  });
  assert.equal(resizedObject({ width: 800, height: 200 }, 'e', -100, 0, true).height, undefined);
  const clamped = resizedObject({ width: 800, height: 200 }, 'se', 900, 900);
  assert.equal(clamped.width, 100);
  assert.equal(clamped.height, 1100);
  const site = blankSite('resized', 'Resized');
  site.pages[0].blocks = [
    { ...newText(), settings: { sizing: { width: 50, height: 200, offset: 25 } } },
  ];
  assert.equal(siteSchema.safeParse(site).success, true);
  site.pages[0].blocks[0].settings.sizing!.width = 80;
  assert.equal(siteSchema.safeParse(site).success, false);
  const { captureSnippet, linkedInstance, expandSnippets } = await import('../lib/site-library');
  const { objectSizing } = await import('../lib/object-sizing');
  site.pages[0].blocks[0].settings.sizing!.width = 50;
  const snippet = captureSnippet(site.pages[0].blocks[0], 'Sized text');
  site.snippets = [snippet];
  const instance = linkedInstance(snippet);
  assert.equal(objectSizing(instance, site)?.width, 50);
  instance.settings.sizing = { width: 75 };
  assert.equal(expandSnippets(site, [instance])[0].settings.sizing?.width, 75);
  assert.equal(snippet.versions[0].root.settings.sizing?.width, 50);
});

import { removeObject, fittedColumns } from '../lib/section-layout';
test('removing a column refits its siblings without flattening nested boxes or changing their content', () => {
  const root = newSection();
  root.settings.columns = 3;
  root.children = Array.from({ length: 3 }, () => {
    const column = newSection();
    column.children = [newText(), newText()];
    return column;
  });
  const before = structuredClone(root);
  const [after] = removeObject([root], root.children[2].id);
  assert.equal(after.settings.columns, 2);
  assert.equal(after.children.length, 2);
  assert.deepEqual(after.children, root.children.slice(0, 2));
  assert.deepEqual(root, before);
  assert.equal(fittedColumns(3, 2), 2);
  const [one] = removeObject([after], after.children[1].id);
  assert.equal(one.settings.columns, 1);
});
