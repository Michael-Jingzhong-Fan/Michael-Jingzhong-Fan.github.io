import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {
  entryInput,
  entrySchema,
  fullEntrySchema,
  memorySchema,
  filterEntries,
  safeUrl,
} from '../lib/contracts';
import { workspaceSchema, emptyWorkspace, settleFocus, parseWorkspace } from '../lib/workspace';
import { notificationPath, serverKey, deviceSchema, configSchema } from '../lib/notifications';
const seed = JSON.parse(fs.readFileSync('backend/seed.json', 'utf8'));
const stamp = { revision: 1, updatedAt: '2026-11-29T12:00:00Z' };
const entries = seed.entries.map((e: object) =>
  fullEntrySchema.parse({ ...e, ...stamp, minutes: 1 }),
);
test('seed and read/write contracts are compatible; server metadata is excluded from writes', () => {
  for (const m of seed.keepsakes) memorySchema.parse({ ...m, ...stamp });
  const full = entries[0];
  assert.ok(!('body' in entrySchema.parse(full)));
  const input = entryInput.parse(full);
  assert.deepEqual(entryInput.parse({ ...full, tags: [' memory ', 'memory'] }).tags, ['memory']);
  assert.ok(!('minutes' in input));
  assert.ok(!('updatedAt' in input));
  for (const change of [
    { date: '2026-02-30' },
    { imageUrl: 'https://tracker.invalid' },
    { category: 'Objects' },
    { slug: '../secret' },
    { title: '\0' },
  ])
    assert.equal(entrySchema.safeParse({ ...full, ...change }).success, false);
  assert.equal(entrySchema.safeParse({ ...full, title: '🌹'.repeat(180) }).success, true);
});
test('search requires every word and combines category filters', () => {
  assert.equal(filterEntries(entries, 'ARCHITECTURE remembering', 'Making things').length, 1);
  assert.equal(filterEntries(entries, 'absent').length, 0);
});
test('tool URLs stay safe and stable across serialization', () => {
  for (const url of [
    'javascript:alert(1)',
    'https:example.com',
    'https://u:p@example.com',
    'https://example.com/' + '界'.repeat(1000),
    'https://example.com/\npath',
  ])
    assert.equal(safeUrl.safeParse(url).success, false);
  assert.equal(safeUrl.parse('https://example.com/calendar'), 'https://example.com/calendar');
});
test('focus uses a durable deadline and settles once even after a long absence', () => {
  const state = {
    ...emptyWorkspace,
    focus: { id: 'focus', label: 'Write', minutes: 25, endsAt: '2026-11-29T12:25:00Z' },
  };
  assert.equal(settleFocus(state, new Date('2026-11-29T12:00:00Z')), state);
  const next = settleFocus(state, new Date('2026-11-29T13:00:00Z'));
  assert.equal(next.focus, null);
  assert.equal(next.sessions.length, 1);
  assert.equal(next.inbox[0].read, false);
  assert.equal(settleFocus(next, new Date('2026-11-29T14:00:00Z')), next);
});
test('workspace exports round-trip under the same bound, including large Unicode captures', () => {
  const state = {
    ...emptyWorkspace,
    captures: Array.from({ length: 500 }, (_, i) => ({
      id: String(i),
      kind: 'note',
      text: '界'.repeat(2000),
      createdAt: '2026-11-29T12:00:00Z',
      completed: false,
      revealOn: null,
    })),
  };
  const value = workspaceSchema.parse(state);
  assert.deepEqual(parseWorkspace(JSON.stringify(value)), value);
  assert.throws(() => parseWorkspace('{"version":2}'));
  assert.throws(() => parseWorkspace(' '.repeat(8_000_001)));
});
test('notification contracts reject malformed keys, devices and external destinations', () => {
  assert.equal(configSchema.safeParse({ enabled: true, publicKey: null }).success, false);
  assert.equal(deviceSchema.safeParse({ id: 'x', token: 'short' }).success, false);
  assert.throws(() => serverKey('bad'));
  for (const url of ['//evil.test', 'https://evil.test', '/\\evil.test', '/a\nb'])
    assert.equal(notificationPath(url), '/observatory');
});
test('service worker bounds messages, confines navigation and never caches private requests', async () => {
  const handlers = new Map<string, (e: unknown) => void>();
  let shown: Record<string, unknown> = {};
  let opened = '';
  let pending = Promise.resolve();
  vm.runInNewContext(fs.readFileSync('public/sw.js', 'utf8'), {
    URL,
    self: {
      location: { origin: 'https://michaelfan.dev' },
      addEventListener: (n: string, h: (e: unknown) => void) => handlers.set(n, h),
      registration: {
        showNotification: async (title: string, options: object) => {
          shown = { title, ...options };
        },
      },
      clients: {
        matchAll: async () => [],
        openWindow: async (url: string) => {
          opened = url;
        },
      },
    },
  });
  handlers.get('push')!({
    data: { json: () => ({ title: 'x'.repeat(200), body: 'y'.repeat(500), url: '//evil.test' }) },
    waitUntil: (p: Promise<void>) => (pending = p),
  });
  await pending;
  assert.equal(String(shown.title).length, 100);
  assert.equal(String(shown.body).length, 300);
  handlers.get('notificationclick')!({
    notification: { close() {}, data: { url: 'https://evil.test' } },
    waitUntil: (p: Promise<void>) => (pending = p),
  });
  await pending;
  assert.equal(opened, 'https://michaelfan.dev/observatory');
  assert.equal(handlers.has('fetch'), false);
});
