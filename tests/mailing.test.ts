import test from 'node:test';
import assert from 'node:assert/strict';
import { newBlock, blankSite } from '../lib/site-builder';
import { emailCampaign } from '../lib/mailing';
import { rewriteContentPackage, type ContentPackage } from '../lib/content-package';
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
