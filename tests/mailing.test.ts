import test from 'node:test';
import assert from 'node:assert/strict';
import { newBlock, blankSite, siteSchema } from '../lib/site-builder';
import { emailCampaign, mailingManagerHref } from '../lib/mailing';
import { rewriteContentPackage, type ContentPackage } from '../lib/content-package';
import { libraryForSite } from '../lib/page-design';
test('mailing lists are reusable functional modules with an optional scoped list connection', () => {
  const site = blankSite('mail-demo', 'Updates');
  const b = newBlock('mailing-list');
  b.settings.mailingListId = crypto.randomUUID();
  site.pages[0].blocks = [b];
  assert.ok(siteSchema.safeParse(site).success);
  assert.ok(libraryForSite(site).some((i) => i.kind === 'mailing-list' && i.category === 'tools'));
  assert.equal(
    new URL(
      mailingManagerHref(site.id, b.settings.mailingListId),
      'https://example.test',
    ).searchParams.get('list'),
    b.settings.mailingListId,
  );
});
test('email drafts require reviewed recipient counts and bounded plain text', () => {
  const d = {
    id: crypto.randomUUID(),
    subject: 'An update',
    body: 'Some thoughts.',
    recipients: 1,
  };
  assert.ok(emailCampaign.safeParse(d).success);
  for (const patch of [
    { subject: 'Bad\r\nSubject' },
    { recipients: 0 },
    { body: '' },
    { recipients: 2001 },
  ])
    assert.equal(emailCampaign.safeParse({ ...d, ...patch }).success, false);
});
test('content copies disconnect mailing audiences rather than copying subscribers or live bindings', () => {
  const site = blankSite('mail-copy', 'Updates');
  site.pages[0].blocks = [
    { ...newBlock('mailing-list'), settings: { mailingListId: crypto.randomUUID() } },
  ];
  const pack: ContentPackage = {
    format: 'in-between-content',
    schemaVersion: 1,
    site,
    resources: [],
    links: [],
    palaces: [],
    assets: [],
  };
  const result = rewriteContentPackage(pack, 'copied', {}) as { site: typeof site };
  assert.equal(result.site.pages[0].blocks[0].settings.mailingListId, undefined);
  assert.ok(site.pages[0].blocks[0].settings.mailingListId);
});
