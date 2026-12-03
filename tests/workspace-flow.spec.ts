import { rememberContentView } from './support/editor';
import { test, expect, type Page } from '@playwright/test';
import { ownerKey } from './support/config';
import { buildBlogKit } from '../lib/blog-kits';
import { newBlock } from '../lib/site-builder';
import { resourcePresets } from '../lib/records';
import { workspaceHref } from '../lib/workspace-navigation';
test.beforeEach(async ({ page }) => rememberContentView(page));
const origin = 'http://127.0.0.1:3000';
async function setup(page: Page) {
  expect(
    (
      await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } })
    ).ok(),
  ).toBe(true);
  const id = 'flow-' + crypto.randomUUID().slice(0, 8),
    kit = buildBlogKit(id, 'A film notebook ' + id, 'film-ranked');
  for (const [path, title] of [
    ['/films', 'Films folder'],
    ['/films/notes', 'Nested note'],
  ])
    kit.site.pages.push({
      id: 'page-' + crypto.randomUUID().slice(0, 8),
      path,
      title,
      description: '',
      templateId: '',
      frame: { navigationStyle: 'inherit', composition: 'inherit' },
      blocks: [{ ...newBlock('markdown'), title, text: 'A nested page.' }],
    });
  expect(
    (await page.request.post('/api/admin/site-kits', { headers: { origin }, data: kit })).ok(),
  ).toBe(true);
  return { id, kit };
}
async function cleanup(page: Page, id: string) {
  const r = await page.request.get('/api/admin/sites/' + id);
  if (r.ok())
    await page.request.delete(`/api/admin/sites/${id}?revision=${(await r.json()).revision}`, {
      headers: { origin },
    });
}
test('workspace journeys preserve selected website and nested page through preview, edit and reload', async ({
  page,
}) => {
  const { id, kit } = await setup(page);
  try {
    await page.goto('/studio');
    await expect(page.getByRole('heading', { name: 'Your websites', exact: true })).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('workspace-home-desktop.png') });
    const card = page
      .getByRole('article')
      .filter({ has: page.getByRole('heading', { name: kit.site.name, exact: true }) });
    await card.getByRole('link', { name: 'Design pages', exact: true }).click();
    await expect(page.getByRole('combobox', { name: 'Website', exact: true })).toHaveValue(id);
    const pages = page.getByRole('navigation', { name: 'Website pages', exact: true });
    await pages.getByRole('button', { name: 'Nested note', exact: true }).click();
    await expect(page).toHaveURL(/page=%2Ffilms%2Fnotes/);
    await pages.getByRole('link', { name: 'Preview selected page ↗', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/studio/sites/${id}/preview/films/notes$`));
    await page
      .getByRole('navigation', { name: 'Preview navigation' })
      .getByRole('link', { name: 'Edit this page', exact: true })
      .click();
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    await expect(
      page.frameLocator('iframe').getByRole('heading', { name: 'Nested note', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Return to workshop', exact: true }).click();
    await expect(page.getByRole('combobox', { name: 'Website', exact: true })).toHaveValue(id);
    await expect(
      page
        .getByRole('navigation', { name: 'Website pages' })
        .getByRole('button', { name: 'Nested note', exact: true }),
    ).toHaveAttribute('aria-current', 'page');
    await page.reload();
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    await page.getByRole('button', { name: 'Return to workshop', exact: true }).click();
    await expect(
      page
        .getByRole('navigation', { name: 'Website pages' })
        .getByRole('button', { name: 'Nested note', exact: true }),
    ).toHaveAttribute('aria-current', 'page');
    await page
      .getByRole('navigation', { name: 'Website pages', exact: true })
      .scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath('website-page-hierarchy-desktop.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    await page
      .getByRole('navigation', { name: 'Website pages', exact: true })
      .scrollIntoViewIfNeeded();
    await expect(
      page
        .getByRole('navigation', { name: 'Website pages', exact: true })
        .getByRole('button', { name: 'Nested note', exact: true }),
    ).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await page.screenshot({ path: test.info().outputPath('website-page-hierarchy-mobile.png') });
  } finally {
    await cleanup(page, id);
  }
});
test('writing uses the selected section and its configuration link opens that same source', async ({
  page,
}) => {
  const { id } = await setup(page);
  try {
    const created = await page.request.post(`/api/admin/sites/${id}/resources`, {
      headers: { origin },
      data: resourcePresets.find((p) => p.id === 'music-review')!.definition,
    });
    expect(created.ok()).toBe(true);
    const source = await created.json();
    await page.goto(workspaceHref('write', { siteId: id, sourceId: source.id }));
    await expect(page.getByRole('heading', { name: source.name, exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Add entry here', exact: true }).click();
    const form = page.getByRole('dialog', { name: 'Add entry', exact: true });
    await expect(form.getByText('Find a song', { exact: true })).toBeVisible();
    await form.getByRole('textbox', { name: 'Title', exact: true }).fill('An ordinary evening');
    await form.getByRole('textbox', { name: 'Writing', exact: true }).fill('A song worth keeping.');
    await form.getByRole('button', { name: 'Save entry', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Private draft saved' })).toBeVisible();
    await page
      .getByRole('link', { name: 'Configure this section in the builder ↗', exact: true })
      .click();
    await expect(
      page.locator('.data-workshop').getByRole('combobox', { name: 'Data source', exact: true }),
    ).toHaveValue(source.id);
    await page.reload();
    await expect(
      page.locator('.data-workshop').getByRole('combobox', { name: 'Data source', exact: true }),
    ).toHaveValue(source.id);
    await page
      .getByRole('navigation', { name: 'Workspace navigation' })
      .getByRole('link', { name: 'Write & publish', exact: true })
      .click();
    await expect(page.getByRole('heading', { name: source.name, exact: true })).toBeVisible();
  } finally {
    await cleanup(page, id);
  }
});
test('workspace navigation protects unsaved site edits and cancelling a leave keeps the current editor', async ({
  page,
}) => {
  const { id, kit } = await setup(page);
  try {
    await page.goto(workspaceHref('sites', { siteId: id }, { tool: 'appearance' }));
    await page.getByLabel('Website name', { exact: true }).fill('Unsaved title');
    const home = page
      .getByRole('navigation', { name: 'Workspace navigation' })
      .getByRole('link', { name: 'Workspace', exact: true });
    page.once('dialog', (d) => d.dismiss());
    await home.click();
    await expect(page.getByLabel('Website name', { exact: true })).toHaveValue('Unsaved title');
    page.once('dialog', (d) => d.accept());
    await home.click();
    await expect(page).toHaveURL(/\/studio$/);
    expect((await (await page.request.get('/api/admin/sites/' + id)).json()).draft.name).toBe(
      kit.site.name,
    );
    await page.goto(workspaceHref('sites', { siteId: id }, { tool: 'appearance' }));
    await page.getByLabel('Website name', { exact: true }).fill('Another unsaved title');
    await page.evaluate(() => {
      const a = document.createElement('a');
      a.href = '/studio/legacy';
      a.textContent = 'Raw navigation fixture';
      document.body.append(a);
    });
    let confirmations = 0;
    const accept = (d: import('@playwright/test').Dialog) => {
      confirmations++;
      void d.accept();
    };
    page.on('dialog', accept);
    await page.getByRole('link', { name: 'Raw navigation fixture', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Create new +', exact: true })).toBeVisible();
    page.off('dialog', accept);
    expect(confirmations).toBe(1);
  } finally {
    await cleanup(page, id);
  }
});
test('mobile canvas opens the selected component inspector in view and saves through the shared page contract', async ({
  page,
}) => {
  const { id } = await setup(page);
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(
      workspaceHref('sites', { siteId: id, pagePath: '/films/notes' }, { tool: 'content' }) +
        '&editor=content',
    );
    await page
      .frameLocator('iframe')
      .getByRole('heading', { name: 'Nested note', exact: true })
      .click({ force: true });
    const inspector = page.getByRole('complementary', { name: 'Design inspector', exact: true });
    await expect(inspector).toBeInViewport();
    await expect(
      inspector.getByRole('button', { name: 'Close inspector', exact: true }),
    ).toBeInViewport();
    await inspector.getByRole('textbox', { name: 'Text / Markdown', exact: true }).click();
    await inspector
      .getByRole('textbox', { name: 'Text / Markdown', exact: true })
      .fill('Edited on a small screen.');
    await expect(page.frameLocator('iframe').locator('.builder-prose')).toContainText(
      'Edited on a small screen.',
    );
    await page.screenshot({ path: test.info().outputPath('canvas-inspector-mobile.png') });
    await inspector.getByRole('button', { name: 'Close inspector', exact: true }).click();
    await expect(inspector).toHaveCount(0);
    await page.getByRole('button', { name: 'Save & review', exact: true }).click();
    await expect(page.getByRole('status', { name: 'Site operation' })).toContainText(
      'saved privately',
    );
    const saved = (await (await page.request.get('/api/admin/sites/' + id)).json()).draft;
    expect(
      saved.pages.find((p: { path: string }) => p.path === '/films/notes').blocks[0].text,
    ).toBe('Edited on a small screen.');
  } finally {
    await cleanup(page, id);
  }
});
