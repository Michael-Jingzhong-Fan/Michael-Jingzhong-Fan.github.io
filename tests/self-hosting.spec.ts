import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { ownerKey } from './support/config';
const origin = 'http://127.0.0.1:3000';
const headers = { origin };
const statusPath = '/api/admin/workspace/interface';
test('the public website and detail templates render compiled components with server-side content', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  for (const [path, selector] of [
    ['/', '.library-header'],
    ['/journal', '.journal-list, .entries-grid'],
    ['/collections', '.memory-card'],
    ['/observatory', '.personal-component textarea'],
    ['/palace', '.scene-items'],
  ] as const) {
    const response = await page.goto(path);
    expect(response?.ok(), path).toBe(true);
    await expect(page.locator(selector).first()).toBeVisible();
  }
  const entry = (await (await page.request.get('/api/entries?limit=1')).json()).entries[0];
  const response = await page.goto('/journal/' + entry.slug);
  expect(await response!.text()).toContain(entry.title);
  await expect(page.getByRole('heading', { name: entry.title, exact: true })).toBeVisible();
  await expect(page.locator('.compiled-personal-detail .article-content')).toBeVisible();
  await expect(page.getByRole('button', { name: /Save|Saved/ }).first()).toBeVisible();
  const memory = (await (await page.request.get('/api/keepsakes?limit=1')).json()).keepsakes[0];
  await page.goto('/memories/' + memory.id);
  await expect(page.getByRole('heading', { name: memory.title, exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('the ordinary visual editor designs the actual builder, with private trial and recoverable activation', async ({
  page,
  browser,
}, info) => {
  test.setTimeout(90000);
  page.setDefaultTimeout(12000);
  expect(
    (await page.request.post('/api/auth/login', { headers, data: { key: ownerKey } })).ok(),
  ).toBe(true);
  const before = await (await page.request.get(statusPath)).json();
  const other = await browser.newContext({ baseURL: origin });
  try {
    await page.goto('/studio/interface');
    await page.getByRole('link', { name: 'Design editor interface', exact: true }).click();
    await expect(page.locator('.design-workbench')).toBeVisible();
    const frame = page.frameLocator('iframe');
    await expect(frame.getByText('Document list', { exact: true })).toBeVisible();
    await page.getByRole('tab', { name: 'Page shape', exact: true }).click();
    await page.getByRole('button', { name: 'Panels on the right', exact: true }).click();
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.locator('.canvas-save-state')).toHaveText('All changes saved');
    await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toBeDisabled();
    let saved = await (await page.request.get(statusPath)).json();
    expect(saved.activeRevision).toBe(before.activeRevision);
    expect(saved.record.draft.pages[0].blocks[0].settings.interfaceLayout).toBe('sidebar-right');
    saved.record.draft.pages[2].blocks[0].children[3].settings.interfaceLayout = 'sidebar-right';
    saved.record.draft.pages[0].blocks[0].children[0].title = 'My writing desk';
    saved.record.draft.pages[3].blocks[0].children[0].title = 'My entries';
    saved.record.draft.theme.accent = '#eec0aa';
    expect(
      (
        await page.request.put('/api/admin/sites/studio-interface', {
          headers,
          data: { revision: saved.record.revision, definition: saved.record.draft },
        })
      ).ok(),
    ).toBe(true);
    saved = await (await page.request.get(statusPath)).json();
    await page.goto('/studio/interface');
    const popupPromise = page.waitForEvent('popup');
    await page.getByRole('link', { name: 'Try saved interface ↗', exact: true }).click();
    const trial = await popupPromise;
    await expect(trial.locator('.library-main')).toBeVisible();
    await expect(trial.getByRole('link', { name: /My writing desk/ })).toBeVisible();
    expect(
      await trial
        .locator('.document-library')
        .evaluate((el) => getComputedStyle(el).getPropertyValue('--gold')),
    ).toBe('#eec0aa');
    await expect(
      trial.getByRole('status').filter({ hasText: 'Private interface trial' }),
    ).toBeVisible();
    const nav = await trial.locator('.library-sidebar').boundingBox(),
      main = await trial.locator('.library-main').boundingBox();
    expect(nav!.x).toBeGreaterThan(main!.x);
    await trial.screenshot({ path: info.outputPath('private-interface-trial.png') });
    await other.request.post('/api/auth/login', { headers, data: { key: ownerKey } });
    const unaffected = await other.newPage();
    await unaffected.goto('/studio');
    await expect(unaffected.locator('.library-main')).toBeVisible();
    expect((await unaffected.locator('.library-sidebar').boundingBox())!.x).toBeLessThan(
      (await unaffected.locator('.library-main').boundingBox())!.x,
    );
    await trial.goto('/studio/sites?site=main&tool=design&editor=layout');
    await expect(trial.locator('.design-workspace.interface-layout-sidebar-right')).toBeVisible();
    expect((await trial.locator('.design-library').boundingBox())!.x).toBeGreaterThan(
      (await trial.locator('.design-canvas-column').boundingBox())!.x,
    );
    await expect(trial.getByRole('button', { name: 'Share', exact: true })).toHaveCount(0);
    await expect(
      trial.getByRole('link', { name: 'Preview saved changes ↗', exact: true }),
    ).toBeInViewport();
    await trial.goto('/studio/write');
    await expect(trial.getByRole('heading', { name: 'My entries', exact: true })).toBeVisible();
    await expect(
      trial.getByRole('status').filter({ hasText: 'Private interface trial' }),
    ).toBeVisible();
    await trial.goto('/');
    await expect(trial.locator('[data-interface-frame="documents"]')).toHaveClass(/sidebar-right/);
    for (const width of [390, 768, 1440]) {
      await trial.setViewportSize({ width, height: 850 });
      await expect(
        trial.getByRole('searchbox', { name: 'Search documents', exact: true }),
      ).toBeInViewport();
      expect(await trial.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
    }
    const accessibility = await new AxeBuilder({ page: trial })
      .include('.document-library')
      .analyze();
    expect(accessibility.violations).toEqual([]);
    await trial.close();
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Activate saved interface', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Interface activated' })).toBeVisible();
    await unaffected.reload();
    await expect(unaffected.locator('[data-interface-frame="documents"]')).toHaveClass(
      /sidebar-right/,
    );
  } finally {
    const state = await (await page.request.get(statusPath)).json();
    await page.request.put('/api/admin/sites/studio-interface', {
      headers,
      data: { revision: state.record.revision, definition: before.record.draft },
    });
    const current = await (await page.request.get(statusPath)).json();
    await page.request.post(statusPath + '/activate', {
      headers,
      data: { revision: before.activeRevision, activeRevision: current.activeRevision },
    });
    await other.close();
  }
});

test('unfinished interface drafts cannot lock out the owner and reset never silently activates them', async ({
  page,
}) => {
  await page.request.post('/api/auth/login', { headers, data: { key: ownerKey } });
  const before = await (await page.request.get(statusPath)).json();
  try {
    const draft = structuredClone(before.record.draft);
    draft.pages[0].blocks[0].children.pop();
    const saved = await page.request.put('/api/admin/sites/studio-interface', {
      headers,
      data: { revision: before.record.revision, definition: draft },
    });
    expect(saved.ok()).toBe(true);
    const revision = (await saved.json()).revision;
    await page.goto('/studio/interface');
    await expect(page.getByRole('alert').filter({ hasText: 'Finish the draft' })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Activate saved interface', exact: true }),
    ).toBeDisabled();
    await page.goto('/studio?interfaceRevision=' + revision);
    await expect(page.locator('.library-main')).toBeVisible();
    await expect(
      page.getByRole('status').filter({ hasText: 'built-in interface is available' }),
    ).toBeVisible();
    await page.goto('/studio/recovery');
    await expect(page.getByRole('heading', { name: 'Editor recovery', exact: true })).toBeVisible();
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Reset interface draft', exact: true }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'restored as a new private draft' }),
    ).toBeVisible();
    expect((await (await page.request.get(statusPath)).json()).activeRevision).toBe(
      before.activeRevision,
    );
  } finally {
    const now = await (await page.request.get(statusPath)).json();
    await page.request.put('/api/admin/sites/studio-interface', {
      headers,
      data: { revision: now.record.revision, definition: before.record.draft },
    });
  }
});
