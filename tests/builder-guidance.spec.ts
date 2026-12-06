import {
  closePageEditor,
  openPageCanvas,
  rememberContentView,
  saveDesignedPage,
} from './support/editor';
import { test, expect } from '@playwright/test';
import { ownerKey } from './support/config';
import { blankSite, newBlock } from '../lib/site-builder';
test.beforeEach(async ({ page }) => rememberContentView(page));
const origin = 'http://127.0.0.1:3000';
test('clear landmarks, quiet structure view and save-review-publish form one reversible builder journey', async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  expect(
    (
      await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } })
    ).ok(),
  ).toBe(true);
  const id = 'guide-' + crypto.randomUUID().slice(0, 8),
    site = blankSite(id, 'Guided website');
  const copy = 'Words that should disappear in structure view.';
  site.pages[0].blocks = [
    { ...newBlock('hero'), title: 'A quiet little website', text: copy },
    {
      ...newBlock('layout'),
      children: [{ ...newBlock('markdown'), title: 'A nested thought', text: copy }],
    },
  ];
  site.pages.push({
    ...structuredClone(site.pages[0]),
    id: 'second',
    path: '/notes',
    title: 'Notes',
    blocks: [],
  });
  expect(
    (await page.request.post('/api/admin/sites', { headers: { origin }, data: site })).ok(),
  ).toBe(true);
  const visitorContext = await browser.newContext({ baseURL: origin });
  try {
    await page.goto(`/studio/sites?site=${id}&tool=pages`);
    await expect(
      page.getByRole('heading', { name: 'Pages & hierarchy', exact: true }),
    ).toBeInViewport();
    const outline = page.getByRole('navigation', { name: 'Website pages', exact: true });
    await expect(
      outline.getByRole('heading', { name: 'Pages in this website', exact: true }),
    ).toBeVisible();
    await expect(outline.getByText('/notes', { exact: true })).not.toBeVisible();
    await outline.locator('.page-list-options > summary').click();
    await outline.getByRole('checkbox', { name: 'Show page details' }).check();
    await expect(outline.getByText('/notes', { exact: true })).toBeVisible();
    await expect(
      outline.getByRole('button', { name: 'Page actions ⋯', exact: true }),
    ).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: test.info().outputPath('pages-desktop.png') });
    await page.getByRole('button', { name: 'Layout', exact: true }).click();
    await openPageCanvas(page);
    const frame = page.frameLocator('iframe');
    await page.getByRole('button', { name: 'Structure', exact: true }).click();
    await expect(frame.getByText(copy, { exact: true })).toHaveCount(0);
    await expect(frame.locator('[data-structure-component=hero]')).toBeVisible();
    await expect(frame.locator('[data-structure-component=markdown]')).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('structure-desktop.png') });
    await page.getByRole('button', { name: 'Content', exact: true }).click();
    await expect(
      frame.getByRole('heading', { name: 'A quiet little website', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Structure', exact: true }).click();
    await page.getByRole('button', { name: 'Next: add components →', exact: true }).click();
    await saveDesignedPage(page);
    await expect(
      page.getByRole('heading', { name: 'Review & publish', exact: true }),
    ).toBeInViewport();
    const review = page.getByRole('region', { name: 'Review website publication' });
    await expect(review.getByText('Draft saved', { exact: true })).toBeVisible();
    expect(
      (await (await page.request.get(`/api/admin/sites/${id}`)).json()).publishedRevision,
    ).toBeNull();
    const previewLink = page.getByRole('link', { name: 'Preview saved draft ↗' });
    await expect(previewLink).toBeInViewport();
    const preview = await page.context().newPage();
    await preview.goto((await previewLink.getAttribute('href'))!);
    await expect(
      preview.getByRole('heading', { name: 'A quiet little website', exact: true }),
    ).toBeVisible();
    await expect(preview.locator('[data-structure-component]')).toHaveCount(0);
    await preview.close();
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await page
      .getByRole('heading', { name: 'Review & publish', exact: true })
      .scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath('review-mobile.png'), fullPage: true });
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Publish website', exact: true }).click();
    await expect(page.getByRole('status', { name: 'Site operation' })).toContainText(
      'Site published',
    );
    const visitor = await visitorContext.newPage();
    await visitor.goto('/sites/' + id);
    await expect(
      visitor.getByRole('heading', { name: 'A quiet little website', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Layout', exact: true }).click();
    await openPageCanvas(page);
    await expect(page.getByRole('button', { name: 'Structure', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(frame.locator('[data-structure-component=hero]')).toBeVisible();
    await closePageEditor(page);
  } finally {
    await visitorContext.close();
    const r = await page.request.get(`/api/admin/sites/${id}`);
    if (r.ok()) {
      const revision = (await r.json()).revision;
      await page.request.post(`/api/admin/sites/${id}/unpublish`, {
        headers: { origin },
        data: { revision },
      });
      await page.request.delete(`/api/admin/sites/${id}?revision=${revision}`, {
        headers: { origin },
      });
    }
  }
});
