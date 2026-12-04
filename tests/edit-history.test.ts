import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startHistory, recordEdit, stepHistory, sameEditedValue } from '../lib/edit-history';
import { modifierKey, historyKey } from '../lib/editor-shortcuts';
import {
  rememberBuilderClipboard,
  readBuilderClipboard,
  clearBuilderClipboard,
} from '../lib/builder-clipboard';
import { blankSite } from '../lib/site-builder';

test('typing is grouped, separate fields and structural edits remain distinct undo steps', () => {
  let state = startHistory('');
  state = recordEdit(state, 'a', 'title', 1000);
  state = recordEdit(state, 'ab', 'title', 1100);
  state = recordEdit(state, 'abc', 'title', 2100);
  state = recordEdit(state, 'body', 'body', 2200);
  state = recordEdit(state, 'deleted', undefined, 2300);
  assert.equal(state.past.length, 4);
  state = stepHistory(state, 'undo');
  assert.equal(state.present.value, 'body');
  state = stepHistory(state, 'undo');
  assert.equal(state.present.value, 'abc');
  state = stepHistory(state, 'undo');
  assert.equal(state.present.value, 'ab');
  state = stepHistory(state, 'undo');
  assert.equal(state.present.value, '');
});
test('new edits after undo clear redo; no-op server echoes preserve it', () => {
  let state = recordEdit(startHistory({ a: 1, b: 2 }), { a: 3, b: 2 });
  state = stepHistory(state, 'undo');
  assert.equal(recordEdit(state, { b: 2, a: 1 }), state);
  state = recordEdit(state, { a: 5, b: 2 });
  assert.equal(state.future.length, 0);
  assert.equal(stepHistory(state, 'redo'), state);
  assert.equal(
    sameEditedValue({ a: 1, nested: { z: 2, a: 3 } }, { nested: { a: 3, z: 2 }, a: 1 }),
    true,
  );
});
test('redo is ordered and a remote reset discards session history', () => {
  let state = recordEdit(recordEdit(startHistory(0), 1), 2);
  state = stepHistory(stepHistory(state, 'undo'), 'undo');
  assert.equal(stepHistory(state, 'redo').present.value, 1);
  assert.equal(stepHistory(stepHistory(state, 'redo'), 'redo').present.value, 2);
  state = startHistory(10);
  assert.equal(stepHistory(state, 'undo').present.value, 10);
  assert.equal(state.future.length, 0);
});
test('typing back to its starting value removes an empty group without erasing structural steps', () => {
  let state = recordEdit(startHistory('a'), 'ab', 'title', 1000);
  state = recordEdit(state, 'a', 'title', 1100);
  assert.equal(state.past.length, 0);
  state = recordEdit(state, 'abc', 'title', 1200);
  assert.equal(stepHistory(state, 'undo').present.value, 'a');
  state = startHistory('a');
  state = recordEdit(state, 'b');
  state = recordEdit(state, 'a');
  assert.equal(stepHistory(state, 'undo').present.value, 'b');
});
test('history is bounded by both snapshot count and memory', () => {
  let state = startHistory('0');
  for (let i = 1; i <= 80; i++) state = recordEdit(state, String(i));
  assert.equal(state.past.length, 40);
  const large = 'x'.repeat(1024 * 1024);
  for (let i = 0; i < 10; i++) state = recordEdit(state, large + i);
  assert.ok(state.past.reduce((sum, entry) => sum + entry.bytes, 0) <= 8 * 1024 * 1024);
  for (let i = 0; i < 10; i++) state = stepHistory(state, 'undo');
  assert.ok(state.future.reduce((sum, entry) => sum + entry.bytes, 0) <= 8 * 1024 * 1024);
});
test('modifier shortcuts support both platforms, Redo alternatives and IME/Alt guards', () => {
  const event = { key: 'Z', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false };
  assert.equal(historyKey(event), 'undo');
  assert.equal(historyKey({ ...event, shiftKey: true }), 'redo');
  assert.equal(historyKey({ ...event, key: 'y' }), 'redo');
  assert.equal(historyKey({ ...event, ctrlKey: false, metaKey: true }), 'undo');
  assert.equal(historyKey({ ...event, altKey: true }), null);
  assert.equal(historyKey({ ...event, isComposing: true }), null);
  assert.equal(modifierKey({ ...event, key: 'Enter' }, 'Enter'), true);
  assert.equal(modifierKey({ ...event, key: 's', shiftKey: true }, 's'), false);
});
test('builder fallback clipboard copies snapshots and can be invalidated by ordinary text copying', () => {
  const page = blankSite('clipboard-test', 'Copy test').pages[0];
  rememberBuilderClipboard({ format: 'in-between-page', siteId: 'clipboard-test', page });
  page.title = 'Changed after copying';
  const copy = readBuilderClipboard();
  assert.equal(copy?.format, 'in-between-page');
  if (copy?.format !== 'in-between-page') throw Error('Expected page packet');
  assert.equal(copy.page.title, 'Copy test');
  copy.page.title = 'Changed after reading';
  assert.notEqual(readBuilderClipboard(), copy);
  const again = readBuilderClipboard();
  assert.equal(again?.format === 'in-between-page' && again.page.title, 'Copy test');
  clearBuilderClipboard();
  assert.equal(readBuilderClipboard(), null);
});
