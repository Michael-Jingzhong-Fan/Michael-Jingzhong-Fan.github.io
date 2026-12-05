import { suggestPageFolder } from '../lib/page-navigation';
import test from 'node:test';
import assert from 'node:assert/strict';
import { pageOutline, workspaceHref } from '../lib/workspace-navigation';
import { placeAuthoringSource } from '../lib/authoring-page';
import { buildBlogKit } from '../lib/blog-kits';
import { newBlock, siteSchema } from '../lib/site-builder';
test('page outline uses nearest existing parents, preserves sibling order and original page indexes', () => {
  const pages = [
    { path: '/films/notes' },
    { path: '/music' },
    { path: '/' },
    { path: '/films' },
    { path: '/deep/missing/child' },
  ];
  assert.deepEqual(
    pageOutline(pages).map((n) => [n.page.path, n.depth, n.index]),
    [
      ['/', 0, 2],
      ['/music', 1, 1],
      ['/films', 1, 3],
      ['/films/notes', 2, 0],
      ['/deep/missing/child', 1, 4],
    ],
  );
  assert.deepEqual(
    pageOutline([{ path: '/one/two' }, { path: '/one' }]).map((n) => n.depth),
    [0, 1],
  );
});
test('workspace links keep site, page and source identities without unsafe string interpolation', () => {
  const scope = { siteId: 'my-films', pagePath: '/films/reviews', sourceId: 'abc' };
  const design = new URL(workspaceHref('sites', scope, { tool: 'pages' }), 'https://example.com');
  assert.equal(design.searchParams.get('site'), scope.siteId);
  assert.equal(design.searchParams.get('page'), scope.pagePath);
  assert.equal(design.searchParams.get('tool'), 'pages');
  assert.equal(new URL(workspaceHref('write', scope), design).searchParams.get('source'), 'abc');
});
test('creating an authoring page does not inherit an unrelated representative component from home', () => {
  const kit = buildBlogKit('personal', 'Personal', 'journal-blog');
  const block = newBlock('markdown');
  kit.site.pages[0].blocks.push(block);
  kit.site.pages[0].presentation = { mode: 'component', blockId: block.id };
  const resource = {
    ...kit.resources[0].definition,
    id: crypto.randomUUID(),
    siteId: kit.site.id,
    revision: 1,
  };
  const next = placeAuthoringSource(kit.site, resource, 'feed');
  assert.equal(next.pages.at(-1)!.presentation, undefined);
  assert.equal(next.pages[0].presentation?.blockId, block.id);
  assert.ok(siteSchema.safeParse(next).success);
});
test('task-based page creation uses shared limits, readable unique paths and inherited site chrome', () => {
  const kit = buildBlogKit('notes', 'Notes', 'journal-blog');
  kit.site.pages[0].frame = {
    navigationStyle: 'none',
    composition: 'dashboard',
    navigation: [{ label: 'Special home', path: '/' }],
  };
  for (let i = 1; i < 51; i++)
    kit.site.pages.push({
      ...structuredClone(kit.site.pages[0]),
      id: 'page-' + i,
      path: '/page-' + i,
    });
  const resource = {
    ...kit.resources[0].definition,
    name: 'Studio',
    id: crypto.randomUUID(),
    siteId: 'notes',
    revision: 1,
  };
  const first = placeAuthoringSource(kit.site, resource, 'feed');
  assert.equal(first.pages.at(-1)!.path, '/studio-2');
  assert.deepEqual(first.pages.at(-1)!.frame, {
    navigationStyle: 'inherit',
    composition: 'inherit',
  });
  const second = placeAuthoringSource(first, { ...resource, id: crypto.randomUUID() }, 'feed');
  assert.equal(second.pages.at(-1)!.path, '/studio-3');
  assert.ok(siteSchema.safeParse(second).success);
  assert.equal(kit.site.pages.length, 51);
});

test('automatic page groups use readable names and avoid reserved or occupied namespaces', () => {
  const site = buildBlogKit('suggestions', 'Notes', 'journal-blog').site;
  site.pages.push({ ...structuredClone(site.pages[0]), id: 'nested', path: '/field-notes/trip' });
  assert.equal(suggestPageFolder(site, 'Fïeld notes'), '/field-notes-2');
  assert.equal(suggestPageFolder(site, 'studio'), '/studio-2');
  assert.equal(suggestPageFolder(site, '🌹', 'notes'), '/notes');
});
