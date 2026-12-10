import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameDefinition, gamePresets } from '../lib/game';
import { resourceDefinition } from '../lib/records';
import { blankSite, newBlock, siteSchema, resolveBlocks } from '../lib/site-builder';
import { presentationBlocks, namespaceBlocks, externalPageUrl } from '../lib/page-presentation';
import { walkBlocks } from '../lib/site-library';
test('game rules share bounded resource/action contracts with Rust', () => {
  for (const fixture of JSON.parse(readFileSync('tests/fixtures/game-cases.json', 'utf8')))
    assert.equal(gameDefinition.safeParse(fixture.definition).success, fixture.valid, fixture.name);
  for (const game of Object.values(gamePresets)) {
    assert.ok(
      resourceDefinition.safeParse({
        name: game.name,
        description: '',
        read: 'workspace',
        write: 'members',
        scope: 'all',
        fields: [],
        game,
      }).success,
    );
    assert.equal(
      resourceDefinition.safeParse({
        name: game.name,
        description: '',
        read: 'workspace',
        write: 'editors',
        scope: 'all',
        fields: [],
        game,
      }).success,
      false,
    );
  }
});
test('page presentation selects meaningful content, honours author overrides and namespaces interactions', () => {
  const site = blankSite('embeds', 'Embeds'),
    page = site.pages[0];
  page.templateId = '';
  const text = { ...newBlock('markdown'), title: 'Writing' },
    sheet = newBlock('spreadsheet');
  page.blocks = [newBlock('hero'), text, sheet];
  assert.equal(presentationBlocks(page, resolveBlocks(site, page)).blocks[0].id, sheet.id);
  page.presentation = { mode: 'auto', blockId: text.id };
  assert.equal(presentationBlocks(page, resolveBlocks(site, page)).blocks[0].id, text.id);
  assert.equal(presentationBlocks(page, resolveBlocks(site, page), 'page').blocks.length, 3);
  page.presentation = { mode: 'link' };
  assert.equal(presentationBlocks(page, resolveBlocks(site, page), 'page').mode, 'link');
  const toggle = {
    ...newBlock('button'),
    settings: { action: 'toggle' as const, targetId: text.id },
  };
  const a = namespaceBlocks([text, toggle], 'a'),
    b = namespaceBlocks([text, toggle], 'b');
  assert.equal(a[1].settings.targetId, a[0].id);
  assert.notEqual(a[0].id, b[0].id);
  assert.equal(
    walkBlocks([...a, ...b]).length,
    new Set(walkBlocks([...a, ...b]).map((b) => b.id)).size,
  );
  page.presentation = { mode: 'component', blockId: 'missing' };
  assert.equal(siteSchema.safeParse(site).success, false);
});
test('external webpage addresses reject scripts, credentials and malformed frames without throwing', () => {
  assert.ok(externalPageUrl('https://example.org/page'));
  for (const url of [
    'javascript:alert(1)',
    'https://',
    'https://user:pass@example.org/',
    'http://example.org/',
    'https://example.org:444/',
    'https://example.org/ bad',
  ]) {
    assert.equal(externalPageUrl(url), false);
    const site = blankSite('bad-frame', 'Bad frame');
    site.pages[0].blocks = [{ ...newBlock('webpage'), href: url }];
    assert.equal(siteSchema.safeParse(site).success, false);
  }
});

import { siteHref } from '../lib/site-links';
import { internalPageTarget } from '../lib/page-links';
test('automatic link previews follow local page identities, resolve domain websites and exclude external destinations and actions', () => {
  const site = blankSite('my-space', 'My space');
  const page = site.pages[0];
  const link = { ...newBlock('links'), href: '/', settings: { pageId: page.id } };
  page.path = '/renamed';
  assert.equal(siteHref('/sites/my-space', '/sites/other-space/notes'), '/sites/other-space/notes');
  assert.equal(internalPageTarget(site, link)?.path, '/renamed');
  assert.equal(
    internalPageTarget(site, { ...link, settings: {}, href: '/sites/other-space/notes' })?.siteId,
    'other-space',
  );
  assert.equal(
    internalPageTarget(site, {
      ...link,
      settings: {},
      href: 'https://michaelfan.dev/sites/other-space/notes',
    })?.path,
    '/notes',
  );
  assert.equal(
    internalPageTarget(site, { ...link, settings: {}, href: 'https://external.example/notes' }),
    null,
  );
  assert.equal(internalPageTarget(site, { ...link, href: '/missing', settings: {} }), null);
  assert.equal(
    internalPageTarget(site, {
      ...newBlock('button'),
      href: '/renamed',
      settings: { action: 'toggle' },
    }),
    null,
  );
});
