import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankSite, newBlock, siteSchema } from '../lib/site-builder';
import { newMagicBox, fillMagicBox } from '../lib/magic-box';
import { newText, placeObject } from '../lib/section-layout';
import { pageLinksPreset, refreshPageGroup, pageGroupInfo } from '../lib/page-groups';
import { removePage } from '../lib/page-navigation';
import { componentHeader, componentizeSiteHeaders } from '../lib/component-header';
const make = () => {
  const site = blankSite('nested', 'Nested');
  site.pages.push({
    ...structuredClone(site.pages[0]),
    id: 'notes',
    path: '/notes',
    title: 'Notes',
  });
  return site;
};
test('real page deletion removes managed items and refresh repairs legacy tombstones while retaining custom decorations', () => {
  const site = make();
  const menu = pageLinksPreset(site);
  const decoration = { ...newText(), text: 'A custom label' };
  menu.children.unshift(decoration);
  site.pages[0].blocks = [menu];
  const deleted = removePage(site, 'notes');
  const refreshed = refreshPageGroup(deleted.pages[0].blocks[0], deleted);
  assert.deepEqual(
    refreshed.children.map((b) => b.settings.linkPageId || b.id),
    [decoration.id, 'home'],
  );
  const legacy = {
    ...menu,
    children: menu.children.map((c) =>
      c.settings.linkPageId === 'notes' ? { ...c, href: '', settings: { clickable: false } } : c,
    ),
  };
  assert.equal(refreshPageGroup(legacy, deleted).children.length, 2);
  assert.equal(siteSchema.safeParse(deleted).success, true);
});
test('header lowering is ordinary, editable, idempotent and preserves functional search and stable page targets', () => {
  const site = make();
  site.pages[0].frame.navigation = [
    { label: 'My notebook', path: '/notes' },
    { label: 'Elsewhere', path: 'https://example.com' },
  ];
  const header = componentHeader(site.pages[0].blocks, site, site.pages[0].frame);
  const menu = header.blocks[0].children.find((b) => b.settings.directoryMode)!;
  assert.equal(menu.children.find((b) => b.settings.linkPageId === 'notes')?.text, 'My notebook');
  assert.equal(menu.children.at(-1)?.href, 'https://example.com');
  assert.equal(header.frame.navigationStyle, 'none');
  assert.equal(header.blocks[0].kind, 'layout');
  assert.equal(header.blocks[0].settings.siteHeader, true);
  assert.ok(
    header.blocks[0].children.some((b) => b.kind === 'button' && b.settings.action === 'search'),
  );
  assert.ok(header.blocks[0].children.some((b) => b.settings.linkPageId === 'home'));
  assert.deepEqual(componentHeader(header.blocks, site, header.frame), header);
  const rendered = componentizeSiteHeaders(site);
  assert.equal(rendered.pages[1].blocks[0].settings.siteHeader, true);
  assert.deepEqual(componentizeSiteHeaders(site), rendered);
  assert.notEqual(rendered.pages[0].blocks[0].id, rendered.pages[1].blocks[0].id);
  assert.equal(siteSchema.safeParse(rendered).success, true);
  assert.equal(site.pages[0].frame.navigationStyle, 'inherit');
});
test('inferred boxes retain their frame and content identities; nested media becomes tight text flow without another phantom group', () => {
  const box = newMagicBox(),
    image = { ...newBlock('image'), imageUrl: '/api/media/00000000-0000-4000-8000-000000000001' };
  const filled = fillMagicBox(box, image);
  assert.equal(filled.id, box.id);
  assert.equal(filled.kind, 'layout');
  assert.equal(filled.children[0].id, image.id);
  assert.equal(filled.settings.boxContent, true);
  const text = { ...newText(), text: 'A real paragraph' };
  const writing = fillMagicBox(box, text);
  const inset = newMagicBox();
  const next = placeObject([writing], inset, {
    id: text.id,
    position: 'inside',
    wrapPosition: { x: 35, y: 60 },
  })[0];
  assert.equal(next.id, box.id);
  assert.equal(next.settings.textFlow, true);
  assert.deepEqual(
    next.children.map((b) => b.id),
    [inset.id, text.id],
  );
  assert.equal(next.children[0].settings.textWrap, 'tight');
  assert.deepEqual(next.children[0].settings.wrapPosition, { x: 35, y: 60 });
  const links = pageLinksPreset(make());
  links.settings.directoryMode = 'previews';
  assert.equal(pageGroupInfo(links, make())?.dockable, true);
  const site = make();
  site.pages[0].blocks = [next, filled];
  assert.equal(
    siteSchema.safeParse(site).success,
    false,
    'aliased frame identities must still be rejected',
  );
});

import { resizedGroup } from '../lib/object-sizing';
test('frame resizing protects unselected content and selected content scales with its frame', () => {
  const member = {
    id: 'image',
    width: 120,
    height: 100,
    right: 124,
    bottom: 104,
    size: { width: 60, height: 100 },
  };
  const start = { size: { width: 60, widthPx: 200 }, width: 200, height: 110 };
  const fixed = resizedGroup(start, 'e', 50, 0, [member], ['frame']);
  assert.equal(fixed.related.image.widthPx, 120);
  const together = resizedGroup(start, 'e', 50, 0, [member], ['frame', 'image']);
  assert.ok(Math.abs(together.related.image.widthPx! - 150) < 0.001);
  const minimum = resizedGroup(start, 'e', -150, 0, [member], ['frame']);
  assert.equal(minimum.size.widthPx, 128);
});

test('link discovery sees through single-content frames without creating nested links or losing child designs', () => {
  const site = make();
  const group = {
    ...newBlock('layout'),
    children: site.pages.map((page) =>
      fillMagicBox(newMagicBox(), {
        ...newText(),
        text: page.title,
        settings: { clickable: true, linkPageId: page.id, linkHref: page.path },
      }),
    ),
  };
  const id = group.children[1].id,
    child = group.children[1].children[0].id;
  assert.equal(pageGroupInfo(group, site)?.mode, 'links');
  site.pages[1].title = 'My journal';
  const refreshed = refreshPageGroup(group, site);
  assert.equal(refreshed.children[1].id, id);
  assert.equal(refreshed.children[1].children[0].id, child);
  assert.equal(refreshed.children[1].children[0].text, 'My journal');
  assert.equal(refreshed.children[1].settings.clickable, undefined);
  site.pages[0].blocks = [group];
  const removed = removePage(site, 'notes');
  assert.equal(removed.pages[0].blocks[0].children.length, 1);
  assert.equal(refreshPageGroup(removed.pages[0].blocks[0], removed).children.length, 1);
  assert.equal(siteSchema.safeParse(removed).success, true);
});

test('deleting a local page does not rewrite an identically named foreign page embed', () => {
  const site = make();
  site.pages[0].blocks = [
    {
      ...newBlock('page-embed'),
      href: '/notes',
      settings: {
        embedSite: 'other-site',
        pageId: 'notes',
        clickable: true,
        linkPageId: 'notes',
        linkHref: '/notes',
      },
    },
  ];
  const next = removePage(site, 'notes');
  assert.equal(next.pages[0].blocks[0].href, '/notes');
  assert.equal(next.pages[0].blocks[0].settings.pageId, 'notes');
  assert.equal(next.pages[0].blocks[0].settings.linkPageId, 'notes');
});
