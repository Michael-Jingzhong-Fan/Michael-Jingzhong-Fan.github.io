import { test, expect } from '@playwright/test';
import { ownerKey } from './support/config';
import { createLibraryDocument, sharePublic } from './support/editor';
const origin = 'http://127.0.0.1:3000';
test('new documents are created from the file browser, save their name automatically and share the saved view', async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } });
  let id = '';
  const reader = await browser.newContext();
  try {
    id = await createLibraryDocument(page, 'A document created in the UI', '', false);
    const record = await (await page.request.get('/api/admin/sites/' + id)).json();
    expect(record.draft.name).toBe('A document created in the UI');
    expect(record.publishedRevision).toBeNull();
    expect((await reader.request.get(origin + '/api/sites/' + id)).status()).toBe(404);
    await sharePublic(page);
    expect((await reader.request.get(origin + '/api/sites/' + id)).status()).toBe(200);
    await page.getByRole('button', { name: 'Share', exact: true }).click();
    const sharing = page.getByRole('dialog', { name: 'Share document' });
    await sharing.getByLabel('General access').selectOption('restricted');
    await expect(sharing.getByLabel('General access')).toHaveValue('restricted');
    expect((await reader.request.get(origin + '/api/sites/' + id)).status()).toBe(404);
  } finally {
    await reader.close();
    if (id) {
      const r = await (await page.request.get('/api/admin/sites/' + id)).json();
      await page.request.delete(`/api/admin/sites/${id}?revision=${r.revision}`, {
        headers: { origin },
      });
    }
  }
});
