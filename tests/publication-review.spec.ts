import { test, expect } from '@playwright/test';
import { ownerKey } from './support/config';
import { sharePublic } from './support/editor';
import { blankSite, newBlock } from '../lib/site-builder';
const origin = 'http://127.0.0.1:3000';
test('explicit public sharing does not expose independent private entry drafts or change source policies', async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } });
  const id = 'sharing-privacy-' + crypto.randomUUID().slice(0, 8),
    site = blankSite(id, 'Shared pages, private sources');
  await page.request.post('/api/admin/sites', { headers: { origin }, data: site });
  const anonymous = await browser.newContext();
  try {
    const source = await (
      await page.request.post(`/api/admin/sites/${id}/resources`, {
        headers: { origin },
        data: {
          name: 'Private notes',
          description: '',
          read: 'workspace',
          write: 'editors',
          scope: 'all',
          fields: [],
        },
      })
    ).json();
    expect(
      (
        await page.request.post(`/api/admin/sites/${id}/resources/${source.id}/drafts`, {
          headers: { origin },
          data: {
            record: { title: 'An independent private draft', body: 'Not public', values: {} },
          },
        })
      ).ok(),
    ).toBe(true);
    site.pages[0].blocks = [{ ...newBlock('records'), settings: { resourceId: source.id } }];
    expect(
      (
        await page.request.put(`/api/admin/sites/${id}`, {
          headers: { origin },
          data: { revision: 1, definition: site },
        })
      ).ok(),
    ).toBe(true);
    await page.goto(`/studio/sites?site=${id}&tool=pages`);
    await sharePublic(page);
    expect((await anonymous.request.get(origin + '/api/sites/' + id)).status()).toBe(200);
    expect(
      (await anonymous.request.get(`${origin}/api/sites/${id}/resources/${source.id}`)).status(),
    ).toBe(401);
    const review = await (
      await page.request.get(`/api/admin/sites/${id}/publication-review`)
    ).json();
    expect(review.sections[0].pendingDrafts).toBe(1);
    expect(review.sections[0].publicEligible).toBe(false);
  } finally {
    await anonymous.close();
    await page.request.put(`/api/admin/sites/${id}/sharing`, {
      headers: { origin },
      data: { visibility: 'restricted' },
    });
    const record = await (await page.request.get('/api/admin/sites/' + id)).json();
    await page.request.delete(`/api/admin/sites/${id}?revision=${record.revision}`, {
      headers: { origin },
    });
  }
});
