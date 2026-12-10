import { closePageEditor, createLibraryDocument, openBuilderTools } from './support/editor';
import { test, expect } from '@playwright/test';
import { ownerKey } from './support/config';

test('create an independent website, section and template in the UI; preview, publish and restore without repo edits', async ({
  page,
  browser,
}) => {
  test.setTimeout(120000);
  let id = '';
  let revision = 1;
  await page.request.post('/api/auth/login', {
    headers: { origin: 'http://127.0.0.1:3000' },
    data: { key: ownerKey },
  });
  try {
    id = await createLibraryDocument(page, 'A separate reading room', '');
    await closePageEditor(page);
    const anon = await browser.newContext();
    const other = await anon.newPage();
    await other.goto('/sites/' + id);
    await expect(other.getByRole('heading', { name: 'A little off the map.' })).toBeVisible();
    await openBuilderTools(page);
    await page.getByRole('button', { name: 'Appearance', exact: true }).click();
    await page
      .getByRole('combobox', { name: 'Navigation layout', exact: true })
      .selectOption('sidebar');
    await openBuilderTools(page);
    await page.getByRole('button', { name: 'Reuse this design', exact: true }).click();
    await page.getByText('Reusable sections and starting layouts', { exact: true }).click();
    await page.getByRole('button', { name: 'Page templates', exact: true }).click();
    await page.getByLabel('Template name', { exact: true }).fill('Reusable review');
    await openBuilderTools(page);
    await page.getByRole('button', { name: 'Page collections', exact: true }).click();
    await page.getByRole('button', { name: 'Add content section', exact: true }).click();
    await page.getByLabel('Section name', { exact: true }).fill('Book reviews');
    await page.getByLabel('Section path', { exact: true }).fill('/reviews');
    await page
      .getByRole('combobox', { name: 'Article template', exact: true })
      .selectOption('article');
    await page.getByRole('button', { name: 'New section post', exact: true }).click();
    await page.getByLabel('Post address', { exact: true }).fill('first-book');
    await page.getByLabel('Post title', { exact: true }).fill('A book worth keeping');
    await page.getByLabel('Post summary', { exact: true }).fill('A short review');
    await page
      .getByLabel('Post Markdown', { exact: true })
      .fill('## A reusable template\n\nWritten entirely in the browser.');
    await page
      .getByRole('combobox', { name: 'Post visibility', exact: true })
      .selectOption('published');
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.getByRole('status', { name: 'Site operation' })).toContainText('Draft saved');
    revision = (await (await page.request.get('/api/admin/sites/' + id)).json()).revision;
    const preview = await page.context().newPage();
    await preview.goto(`/studio/sites/${id}/preview/reviews/first-book`);
    await expect(
      preview.getByRole('heading', { name: 'A book worth keeping', exact: true }),
    ).toBeVisible();
    await expect(
      preview.getByRole('heading', { name: 'A reusable template', exact: true }),
    ).toBeVisible();
    await expect(preview.locator('.builder-preview-banner')).toContainText('PRIVATE SITE DRAFT');
    await other.goto(`/studio/sites/${id}/preview/reviews`);
    await expect(other).toHaveURL(/\/studio$/);
    await page
      .getByRole('textbox', { name: 'Post summary', exact: true })
      .fill('Saved by Publish website');
    let failSave = true,
      failPublish = true;
    await page.route('**/api/admin/sites/' + id, async (route) => {
      if (route.request().method() === 'PUT' && failSave) {
        failSave = false;
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Save interrupted for verification' }),
        });
      } else await route.continue();
    });
    await page.route('**/api/admin/sites/' + id + '/publish', async (route) => {
      if (failPublish) {
        failPublish = false;
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Publication interrupted for verification' }),
        });
      } else await route.continue();
    });
    await page.getByRole('button', { name: /Continue to review/ }).click();
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Publish website', exact: true }).click();
    await expect(page.getByRole('alert', { name: 'Site operation error' })).toContainText(
      'Save interrupted',
    );
    expect((await (await page.request.get('/api/admin/sites/' + id)).json()).revision).toBe(
      revision,
    );
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Publish website', exact: true }).click();
    await expect(page.getByRole('alert', { name: 'Site operation error' })).toContainText(
      'Your draft is saved, but publication did not finish.',
    );
    await expect(
      page.getByText('The saved website changed. Reload the website before publishing.', {
        exact: false,
      }),
    ).toHaveCount(0);
    const savedByPublish = await (await page.request.get('/api/admin/sites/' + id)).json();
    expect(savedByPublish.revision).toBe(revision + 1);
    expect(savedByPublish.publishedRevision).toBeNull();
    expect(savedByPublish.draft.collections[0].items[0].summary).toBe('Saved by Publish website');
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Publish website', exact: true }).click();
    await expect(page.getByRole('status', { name: 'Site operation' })).toContainText(
      'Website saved and published',
    );
    const published = await (await page.request.get('/api/admin/sites/' + id)).json();
    expect(published.revision).toBe(savedByPublish.revision);
    expect(published.publishedRevision).toBe(published.revision);
    await other.goto(`/sites/${id}/reviews/first-book`);
    await expect(
      other.getByRole('heading', { name: 'A book worth keeping', exact: true }),
    ).toBeVisible();
    await expect(other.locator('.brand')).toContainText('A SEPARATE READING ROOM');
    await expect(other.locator('.site-frame.layout-sidebar')).toBeVisible();
    await page.getByRole('button', { name: 'Layout', exact: true }).click();
    await openBuilderTools(page);
    await page.getByRole('button', { name: 'Appearance', exact: true }).click();
    await page.getByLabel('Website name', { exact: true }).fill('An unpublished identity');
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.getByRole('status', { name: 'Site operation' })).toContainText('Draft saved');
    // Keep the revision being restored separate from later private saves.
    await other.reload();
    await expect(other.locator('.brand')).toContainText('A SEPARATE READING ROOM');
    await openBuilderTools(page);
    await page.getByRole('button', { name: 'History', exact: true }).click();
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Restore revision ' + revision, exact: true }).click();
    await expect(page.getByRole('status', { name: 'Site operation' })).toContainText(
      'restored as a private draft',
    );
    revision = 4;
    await page.setViewportSize({ width: 390, height: 844 });
    await openBuilderTools(page);
    await page.getByRole('button', { name: 'Appearance', exact: true }).click();
    await expect(page.getByLabel('Website name', { exact: true })).toHaveValue(
      'A separate reading room',
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    // Capture the same mobile viewport used by the overflow assertion.
    await page.screenshot({ path: 'test-results/site-workshop-mobile.png', fullPage: false });
    await preview.close();
    await anon.close();
  } finally {
    const read = await page.request.get('/api/admin/sites/' + id);
    if (read.ok()) revision = (await read.json()).revision;
    await page.request.post(`/api/admin/sites/${id}/unpublish`, {
      headers: { origin: 'http://127.0.0.1:3000' },
      data: { revision },
    });
    await page.request.delete(`/api/admin/sites/${id}?revision=${revision}`, {
      headers: { origin: 'http://127.0.0.1:3000' },
    });
  }
});
