import { expect } from './support/fields';
import { test, type Page } from '@playwright/test';
import { ownerKey } from './support/config';
import { blankSite, newBlock, type SiteDefinition } from '../lib/site-builder';
import { captureSnippet, linkedInstance } from '../lib/site-library';
const headers = { origin: 'http://127.0.0.1:3000' };
async function login(page: Page) {
  expect(
    (await page.request.post('/api/auth/login', { headers, data: { key: ownerKey } })).ok(),
  ).toBe(true);
}
async function make(page: Page, name: string, pages = 1) {
  const site = blankSite('flow-' + crypto.randomUUID().slice(0, 8), name);
  site.pages[0].blocks = [
    { ...newBlock('hero'), title: 'Some kept words', text: 'An introduction.' },
  ];
  for (let i = 1; i < pages; i++)
    site.pages.push({
      ...structuredClone(site.pages[0]),
      id: 'chapter-' + i,
      path: '/chapter-' + i,
      title: 'Chapter ' + i,
      blocks: [{ ...newBlock('hero'), title: 'Chapter ' + i }],
    });
  expect((await page.request.post('/api/admin/sites', { headers, data: site })).ok()).toBe(true);
  await page.request.post(`/api/workspace/library/${site.id}/visit`, {
    headers,
    data: { pageId: site.pages[0].id, mode: 'content' },
  });
  return site;
}
async function remove(page: Page, site: SiteDefinition) {
  const r = await page.request.get('/api/admin/sites/' + site.id);
  if (r.ok())
    await page.request.delete(`/api/admin/sites/${site.id}?revision=${(await r.json()).revision}`, {
      headers,
    });
}
test('Documents returns to the same folder, search, scroll and file; reload and browser history retain the view', async ({
  page,
}) => {
  test.setTimeout(120000);
  await login(page);
  const sites: SiteDefinition[] = [];
  const folder = 'Context ' + crypto.randomUUID().slice(0, 6);
  try {
    for (let i = 0; i < 24; i++) {
      const site = await make(page, 'Context document ' + String(i).padStart(2, '0'));
      sites.push(site);
      await page.request.post(`/api/workspace/library/${site.id}/preferences`, {
        headers,
        data: { folder },
      });
    }
    await page.goto('/studio');
    await page.getByRole('button', { name: folder, exact: true }).click();
    await page
      .getByRole('searchbox', { name: 'Search documents', exact: true })
      .fill('Context document');
    await page.getByRole('combobox', { name: 'Sort documents', exact: true }).selectOption('name');
    const content = page.locator('.library-content');
    await content.evaluate((el) => {
      el.scrollTop = 650;
    });
    const chosen = page.getByRole('link', { name: 'Context document 14', exact: true });
    await chosen.click();
    await expect(page.locator('.design-workbench')).toBeVisible();
    await page.getByRole('link', { name: 'Back to document library', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Search results', exact: true })).toBeVisible();
    await expect(
      page.getByRole('searchbox', { name: 'Search documents', exact: true }),
    ).toHaveFieldValue('Context document');
    await expect(
      page.getByRole('combobox', { name: 'Sort documents', exact: true }),
    ).toHaveFieldValue('name');
    await expect(chosen).toBeFocused();
    expect(await content.evaluate((el) => el.scrollTop)).toBeGreaterThan(500);
    await page.reload();
    await expect(chosen).toBeFocused();
    await page.getByRole('button', { name: 'Recent', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Recent', exact: true })).toBeVisible();
    await page.goBack();
    await expect(
      page.getByRole('searchbox', { name: 'Search documents', exact: true }),
    ).toHaveFieldValue('Context document');
    expect(new URL(page.url()).searchParams.get('folder')).toBe(folder);
  } finally {
    for (const s of sites) await remove(page, s);
  }
});
test('Back protects unsaved work, saving blocks navigation, and cancelling never adds history entries', async ({
  page,
}) => {
  test.setTimeout(90000);
  await login(page);
  const site = await make(page, 'Back protection ' + crypto.randomUUID().slice(0, 6));
  let release = () => {};
  try {
    await page.goto('/studio');
    await page.getByRole('link', { name: site.name, exact: true }).click();
    await expect(page.locator('.design-workbench')).toBeVisible();
    const frame = page.frameLocator('iframe');
    await frame
      .getByRole('button', { name: 'Edit heading directly', exact: true })
      .first()
      .dblclick();
    const title = frame.getByRole('textbox', { name: 'Edit heading directly', exact: true });
    await title.fill('Unsaved history protection');
    await title.press('ControlOrMeta+Enter');
    const historyLength = await page.evaluate(() => history.length);
    page.once('dialog', (d) => d.dismiss());
    await page.goBack().catch(() => {});
    await expect(page).toHaveURL(new RegExp('site=' + site.id));
    await expect(
      frame.getByRole('button', { name: 'Edit heading directly', exact: true }).first(),
    ).toContainText('Unsaved history protection');
    expect(await page.evaluate(() => history.length)).toBe(historyLength);
    await page.evaluate(() => {
      location.hash = 'first-position';
    });
    await expect(page).toHaveURL(/#first-position$/);
    await page.evaluate(() => {
      location.hash = 'second-position';
    });
    await expect(page).toHaveURL(/#second-position$/);
    page.once('dialog', (d) => d.dismiss());
    await page.evaluate(() => history.go(-3));
    await expect(page).toHaveURL(/#second-position$/);
    expect(await page.evaluate(() => history.length)).toBe(historyLength + 2);
    // Hash-only navigation stays inside this editing session and needs no discard prompt.
    await page.evaluate(() => history.go(-2));
    await expect(page).not.toHaveURL(/#(?:first|second)-position$/);
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/api/admin/sites/' + site.id, async (route) => {
      if (route.request().method() === 'PUT') await pending;
      await route.continue();
    });
    await page.keyboard.press('ControlOrMeta+s');
    await expect(page.locator('.design-workbench')).toHaveAttribute('aria-busy', 'true');
    await page.goBack().catch(() => {});
    await expect(page).toHaveURL(new RegExp('site=' + site.id));
    await expect(
      page.getByRole('status').filter({ hasText: 'wait for the current save' }),
    ).toBeVisible();
    release();
    await expect(page.locator('.canvas-save-state, .builder-save-state')).toContainText(
      'All changes saved',
    );
    await expect(page.locator('.canvas-save-state')).toHaveText('All changes saved');
    await page.goBack();
    await expect(page.locator('.library-main')).toBeVisible();
    await page.goForward();
    await expect(page.locator('.design-workbench')).toBeVisible();
    await expect(
      frame.getByRole('button', { name: 'Edit heading directly', exact: true }).first(),
    ).toContainText('Unsaved history protection');
  } finally {
    release();
    await remove(page, site);
  }
});
test('page creation names and places the page before editing; mobile page navigation has a useful visible list', async ({
  page,
}, info) => {
  test.setTimeout(60000);
  await login(page);
  const site = await make(page, 'Page planning', 13);
  try {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/studio/sites?site=' + site.id + '&tool=pages');
    const outline = page.getByRole('navigation', { name: 'Website pages', exact: true });
    await expect(outline.getByRole('button', { name: 'Chapter 3', exact: true })).toBeInViewport();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(outline.getByRole('button', { name: 'Chapter 3', exact: true })).toBeInViewport();
    await outline.getByRole('button', { name: 'Add page', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Add a page', exact: true });
    await page.setViewportSize({ width: 390, height: 568 });
    await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeInViewport();
    await expect(dialog.getByRole('button', { name: 'Add page', exact: true })).toBeInViewport();
    await dialog.locator('.editor-body').evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeInViewport();
    await expect(dialog.getByRole('button', { name: 'Add page', exact: true })).toBeInViewport();
    await page.setViewportSize({ width: 390, height: 844 });
    await dialog.getByRole('textbox', { name: 'Page name', exact: true }).fill('Summer journal');
    await dialog
      .getByRole('combobox', { name: 'Place under', exact: true })
      .selectOption('chapter-2');
    await dialog.getByRole('button', { name: 'Add page', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Page name', exact: true })).toBeInViewport();
    await expect(page.getByRole('textbox', { name: 'Page name', exact: true })).toHaveFieldValue(
      'Summer journal',
    );
    await page.keyboard.press('ControlOrMeta+s');
    await expect(page.locator('.canvas-save-state, .builder-save-state')).toContainText(
      'All changes saved',
    );
    const saved = await (await page.request.get('/api/admin/sites/' + site.id)).json();
    const added = saved.draft.pages.find((p: { title: string }) => p.title === 'Summer journal');
    expect(added.path).toBe('/chapter-2/summer-journal');
    expect(saved.draft.navigation.some((n: { path: string }) => n.path === added.path)).toBe(true);
    expect(saved.publishedRevision).toBeNull();
    await page.getByRole('button', { name: '← Back to pages', exact: true }).click();
    await expect(outline.getByRole('button', { name: 'Add page', exact: true })).toBeInViewport();
    await page.screenshot({ path: info.outputPath('page-planning-mobile.png') });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  } finally {
    await remove(page, site);
  }
});
test('mobile canvas retains both docks without covering the page; focused presets and insertion remain usable', async ({
  page,
}, info) => {
  test.setTimeout(60000);
  await login(page);
  const site = await make(page, 'Mobile composing');
  site.theme.navigationStyle = 'none';
  expect(
    (
      await page.request.put('/api/admin/sites/' + site.id, {
        headers,
        data: { revision: 1, definition: site },
      })
    ).ok(),
  ).toBe(true);
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/studio/sites?site=' + site.id + '&tool=design&editor=layout');
    const dock = page.locator('.design-library'),
      inspector = page.locator('.design-inspector');
    await expect(dock).toBeVisible();
    await expect(inspector).toBeVisible();
    expect((await page.locator('.design-viewport').boundingBox())!.height).toBeGreaterThan(350);
    await dock.getByRole('tab', { name: 'Presets', exact: true }).click();
    await dock.getByRole('combobox', { name: 'Component category' }).selectOption('structure');
    await dock.getByRole('button', { name: 'Add Two boxes', exact: true }).click();
    await expect(page.frameLocator('iframe').locator('.module-layout')).toHaveCount(3);
    // The phone command menu exposes history without filling the toolbar with extra buttons.
    await page.getByRole('button', { name: 'Page actions', exact: true }).click();
    await page.getByRole('button', { name: 'Undo canvas edit', exact: true }).click();
    await expect(page.frameLocator('iframe').locator('.module-layout')).toHaveCount(0);
    await expect(dock).toBeVisible();
    await expect(inspector).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add a box', exact: true })).toBeInViewport();
    await page.screenshot({ path: info.outputPath('mobile-canvas.png') });
  } finally {
    await remove(page, site);
  }
});
test('page addresses apply atomically and reusable links remain saveable after renaming and deleting their destination', async ({
  page,
}) => {
  await login(page);
  const site = await make(page, 'Reusable destinations', 2);
  try {
    const snippet = captureSnippet(
      {
        ...newBlock('button'),
        title: 'Open chapter',
        href: '/chapter-1',
        settings: { pageId: 'chapter-1' },
      },
      'Chapter link',
    );
    site.snippets.push(snippet);
    site.pages[0].blocks.push(linkedInstance(snippet));
    let record = await (await page.request.get('/api/admin/sites/' + site.id)).json();
    expect(
      (
        await page.request.put('/api/admin/sites/' + site.id, {
          headers,
          data: { revision: record.revision, definition: site },
        })
      ).ok(),
    ).toBe(true);
    await page.goto('/studio/sites?site=' + site.id + '&tool=pages');
    const outline = page.getByRole('navigation', { name: 'Website pages', exact: true });
    await outline.getByRole('button', { name: 'Chapter 1', exact: true }).click();
    await page.getByText('Advanced page options', { exact: true }).click();
    await page.getByText('Page address & search description', { exact: true }).click();
    await page.getByRole('button', { name: 'Change page address…', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Change page address', exact: true });
    await dialog.getByRole('textbox', { name: 'Page path', exact: true }).fill('/studio');
    await dialog.getByRole('button', { name: 'Apply address', exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText('available page address');
    await dialog.getByRole('textbox', { name: 'Page path', exact: true }).fill('/renamed-chapter');
    await dialog.getByRole('button', { name: 'Apply address', exact: true }).click();
    await expect(dialog).not.toBeVisible();
    await page.keyboard.press('ControlOrMeta+s');
    await expect(page.locator('.canvas-save-state, .builder-save-state')).toContainText(
      'All changes saved',
    );
    record = await (await page.request.get('/api/admin/sites/' + site.id)).json();
    expect(record.draft.snippets[0].versions[0]).toEqual(snippet.versions[0]);
    expect(record.draft.snippets[0].versions.at(-1).root.href).toBe('/renamed-chapter');
    await outline.getByRole('button', { name: 'Chapter 1', exact: true }).focus();
    page.once('dialog', (d) => d.accept());
    await page.keyboard.press('Delete');
    await page.keyboard.press('ControlOrMeta+s');
    await expect(page.locator('.canvas-save-state, .builder-save-state')).toContainText(
      'All changes saved',
    );
    record = await (await page.request.get('/api/admin/sites/' + site.id)).json();
    expect(record.draft.pages).toHaveLength(1);
    expect(record.draft.snippets[0].versions[0]).toEqual(snippet.versions[0]);
    expect(record.draft.snippets[0].versions.at(-1).root.href).toBe('');
    expect(record.publishedRevision).toBeNull();
  } finally {
    await remove(page, site);
  }
});
