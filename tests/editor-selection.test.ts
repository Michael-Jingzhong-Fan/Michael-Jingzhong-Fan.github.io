import test from 'node:test';
import assert from 'node:assert/strict';
import { nextCanvasSelection, correspondingSelection } from '../lib/editor-selection';
import { blankSite } from '../lib/site-builder';
import { duplicatePage } from '../lib/page-formats';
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
