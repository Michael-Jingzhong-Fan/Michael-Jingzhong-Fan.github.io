import { openPageCanvas, saveContentAndReview, saveLayoutAndContinue } from './support/editor';
import { test, expect } from '@playwright/test';
import { blankSite } from '../lib/site-builder';
import { ownerKey } from './support/config';
const origin = 'http://127.0.0.1:3000';
test('a shop prefab composes real product and private-enquiry applications without code', async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } });
  const id = 'shop-module-' + crypto.randomUUID().slice(0, 8),
    site = blankSite(id, 'Shop workspace');
  site.pages[0].blocks = [];
  const created = await page.request.post('/api/admin/sites', { headers: { origin }, data: site });
  expect(created.ok(), await created.text()).toBe(true);
  try {
    await page.goto('/studio/sites?site=' + id + '&tool=pages');
    await openPageCanvas(page);
    await page.getByRole('tab', { name: 'Components', exact: true }).click();
    await page
      .getByRole('combobox', { name: 'Component category', exact: true })
      .selectOption('tools');
    await page.getByRole('button', { name: 'Add Shop & enquiries', exact: true }).click();
    const frame = page.frameLocator('iframe');
    await expect(frame.locator('[data-structure-component=records]')).toHaveCount(2);
    for (const [index, preset] of [
      [0, 'listings'],
      [1, 'private-chat'],
    ] as const) {
      await frame
        .locator('[data-structure-component=records]')
        .nth(index)
        .click({ button: 'right', force: true });
      const inspector = page.getByRole('complementary', { name: 'Design inspector' });
      await expect(
        inspector.getByRole('combobox', { name: 'Starting point', exact: true }),
      ).toHaveValue(preset);
      await inspector.getByRole('button', { name: 'Create and connect data', exact: true }).click();
      await expect(
        inspector.getByRole('combobox', { name: 'Entries for this application', exact: true }),
      ).toHaveValue(/[a-f0-9-]{36}/);
      await page.getByRole('button', { name: 'Open layout tools', exact: true }).click();
    }
    await page.getByRole('tab', { name: 'Components', exact: true }).click();
    await page
      .getByRole('combobox', { name: 'Component category', exact: true })
      .selectOption('tools');
    const popupReady = page.waitForEvent('popup');
    await page
      .locator('.dock-component')
      .filter({ has: page.getByText('Shop & enquiries', { exact: true }) })
      .getByRole('button', { name: 'Use filled template ↗', exact: true })
      .click();
    const popup = await popupReady;
    await popup.waitForURL(/\/studio\/sites\?site=/, { timeout: 60000 });
    await expect(popup.locator('.editor-mode-content')).toBeVisible();
    const copyId = new URL(popup.url()).searchParams.get('site')!;
    const template = await (await page.request.get('/api/admin/sites/' + copyId)).json();
    expect(template.draft.pages.map((p: { path: string }) => p.path)).toEqual([
      '/',
      '/shop-checkout',
      '/shop-enquiries',
    ]);
    expect(template.publishedRevision).toBeNull();
    const copyResources = await (
      await page.request.get(`/api/admin/sites/${copyId}/resources`)
    ).json();
    const products = copyResources.resources.find((r: { name: string }) =>
      r.name.includes('Listings'),
    );
    expect(
      (await (await page.request.get(`/api/sites/${copyId}/resources/${products.id}`)).json())
        .records,
    ).toHaveLength(2);
    await popup.close();
    await page.request.delete(`/api/admin/sites/${copyId}?revision=${template.revision}`, {
      headers: { origin },
    });
    await saveLayoutAndContinue(page);
    await saveContentAndReview(page);
    const saved = await (await page.request.get('/api/admin/sites/' + id)).json();
    const parts = saved.draft.pages[0].blocks[0].children;
    expect(parts).toHaveLength(2);
    expect(parts[0].settings.resourceId).not.toBe(parts[1].settings.resourceId);
    const resources = await (await page.request.get(`/api/admin/sites/${id}/resources`)).json();
    expect(resources.resources).toHaveLength(2);
    expect(resources.resources.some((r: { conversations?: boolean }) => r.conversations)).toBe(
      true,
    );
    expect(
      resources.resources.some((r: { fields: { id: string }[] }) =>
        r.fields.some((f) => f.id === 'purchase'),
      ),
    ).toBe(true);
  } finally {
    const saved = await (await page.request.get('/api/admin/sites/' + id)).json();
    await page.request.delete(`/api/admin/sites/${id}?revision=${saved.revision}`, {
      headers: { origin },
    });
  }
});
