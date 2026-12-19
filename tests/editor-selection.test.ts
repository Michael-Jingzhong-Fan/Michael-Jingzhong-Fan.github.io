import test from 'node:test';
import assert from 'node:assert/strict';
import {
  nextCanvasSelection,
  correspondingSelection,
  correspondingContentSelection,
} from '../lib/editor-selection';
import { blankSite } from '../lib/site-builder';
import { changedFormat, duplicatePage } from '../lib/page-formats';
test('selection enters groups progressively, changes siblings at the current depth and treats atomic components as leaves', () => {
  const parents: Record<string, string> = {
    group: 'root',
    nested: 'group',
    text: 'nested',
    image: 'nested',
    sibling: 'group',
    menu: 'root',
  };
  const parent = (id: string) => parents[id];
  assert.equal(nextCanvasSelection('text', undefined, parent), 'group');
  assert.equal(nextCanvasSelection('text', 'group', parent), 'nested');
  assert.equal(nextCanvasSelection('text', 'nested', parent), 'text');
  assert.equal(nextCanvasSelection('text', 'text', parent), 'text');
  assert.equal(nextCanvasSelection('image', 'text', parent), 'image');
  assert.equal(nextCanvasSelection('sibling', 'text', parent), 'sibling');
  assert.equal(nextCanvasSelection('text', 'menu', parent), 'group');
  assert.equal(nextCanvasSelection('menu', 'text', parent), 'menu');
  const background = (id: string) => id === 'group';
  assert.equal(nextCanvasSelection('text', undefined, parent, background), 'nested');
  assert.equal(nextCanvasSelection('text', 'nested', parent, background), 'text');
  assert.equal(nextCanvasSelection('group', undefined, parent, background), undefined);
  const site = blankSite('selection', 'Selection'),
    base = site.pages[0];
  const copy = duplicatePage(site, base);
  site.pages.push(copy);
  const source = base.blocks[0].id,
    local = copy.formatLink!.map[source];
  assert.equal(correspondingSelection(site, base.id, copy.id, source), local);
  assert.equal(correspondingSelection(site, copy.id, base.id, local), source);
  assert.equal(correspondingSelection(site, copy.id, base.id, 'local-writing'), undefined);
});

import { newBlock, siteSchema } from '../lib/site-builder';
import { composeContent, canCompose, hasContentSlot } from '../lib/content-composition';
import { replaceCanvasBlocks, toCanvas } from '../lib/visual-adapter';
import { layoutBackground } from '../lib/editor-layers';
import { freshBlocks } from '../lib/page-design';
test('entering prebuilt writing creates ordinary movable children without duplicating or recursively splitting text', () => {
  const original = { ...newBlock('hero'), title: 'My heading', text: 'Keep my writing.' };
  const before = structuredClone(original);
  const { block, fields } = composeContent(original);
  assert.deepEqual(original, before);
  assert.deepEqual(
    block.children.map((b) => b.kind),
    ['heading', 'markdown'],
  );
  assert.equal(block.children[0].settings.headingLevel, 1);
  assert.equal(block.children[0].id, fields.title);
  assert.equal(block.children[1].text, original.text);
  assert.equal(canCompose(block.children[1]), false);
  assert.equal(hasContentSlot(original), false);
  assert.equal(layoutBackground(original, 'root'), false);
  const canvas = toCanvas([original]);
  canvas.root.props!.siteName = 'Still my site';
  assert.equal(replaceCanvasBlocks(canvas, [block]).root.props!.siteName, 'Still my site');
  assert.equal(hasContentSlot(block), true);
  block.children.reverse();
  const copied = freshBlocks([block.children[1]])[0];
  assert.equal(copied.title, original.title);
  assert.notEqual(copied.id, fields.title);
  assert.equal(composeContent(block).block, block);
  const site = blankSite('parts', 'Parts');
  site.pages[0].blocks = [block];
  assert.equal(siteSchema.safeParse(site).success, true);
  const beforePage = { ...site.pages[0], blocks: [original] };
  assert.deepEqual(changedFormat(beforePage, site.pages[0]), []);
  const inherited = blankSite('inherited-parts', 'Inherited parts');
  inherited.pages[0].blocks = [original];
  const child = duplicatePage(inherited, inherited.pages[0]);
  inherited.pages.push(child);
  inherited.pages[0].blocks = [block];
  assert.equal(
    correspondingContentSelection(
      inherited,
      inherited.pages[0].id,
      child.id,
      fields.title,
      'title',
    ),
    child.blocks[0].id,
  );
  child.blocks[0] = composeContent(child.blocks[0]).block;
  assert.equal(
    correspondingContentSelection(
      inherited,
      inherited.pages[0].id,
      child.id,
      fields.title,
      'title',
    ),
    child.blocks[0].children[0].id,
  );
});

import { selectionRoots } from '../lib/editor-selection';
test('structural selection includes a selected subtree once and survives malformed parent cycles', () => {
  const parent = (id: string): string | undefined =>
    ({ image: 'frame', frame: 'root', a: 'b', b: 'a' })[id];
  assert.deepEqual(selectionRoots(['frame', 'image', 'frame', 'other'], parent), [
    'frame',
    'other',
  ]);
  assert.deepEqual(selectionRoots(['image'], parent), ['image']);
  assert.deepEqual(selectionRoots(['a'], parent), ['a']);
});
