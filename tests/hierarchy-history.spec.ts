import { expect, fieldCaret } from './support/fields';
import { test } from '@playwright/test';
import { blankSite, newBlock } from '../lib/site-builder';
import { newSection, newText } from '../lib/section-layout';
import { ownerKey } from './support/config';
import { rememberContentView } from './support/editor';
const origin = 'http://127.0.0.1:3000',
  headers = { origin };
async function sign(page: import('@playwright/test').Page) {
  await page.request.post('/api/auth/login', { headers, data: { key: ownerKey } });
  await rememberContentView(page);
}
async function remove(page: import('@playwright/test').Page, id: string) {
  const record = await (await page.request.get('/api/admin/sites/' + id)).json();
  await page.request.delete('/api/admin/sites/' + id + '?revision=' + record.revision, { headers });
}
test('hover and click follow groups; one click edits text inside an entered group; deleting a column refits all four surviving boxes', async ({
  page,
}) => {
  test.setTimeout(90000);
  await sign(page);
  const site = blankSite('groups-' + crypto.randomUUID().slice(0, 8), 'Grouped dashboard');
  site.theme.navigationStyle = 'none';
  const root = newSection();
  root.settings.columns = 3;
  root.children = Array.from({ length: 3 }, (_, column) => {
    const group = newSection();
    group.children = Array.from({ length: 2 }, (_, box) => {
      const card = newSection();
      card.children = [{ ...newBlock('heading'), title: 'Box ' + column + ' ' + box }, newText()];
      return card;
    });
    return group;
  });
  site.pages[0].blocks = [root];
  expect((await page.request.post('/api/admin/sites', { headers, data: site })).ok()).toBe(true);
  try {
    await page.goto('/studio/sites?site=' + site.id + '&tool=content&editor=content');
    const frame = page.frameLocator('iframe');
    const first = root.children[0].children[0],
      text = first.children[0];
    const leaf = frame.locator('.canvas-module[data-canvas-component="' + text.id + '"]');
    const title = leaf.getByRole('button', { name: 'Edit heading directly', exact: true });
    for (const id of [root.id, root.children[0].id, first.id]) {
      await title.hover();
      await expect(frame.locator('[data-canvas-hover=true]')).toHaveAttribute(
        'data-canvas-component',
        id,
      );
      await expect(title).toHaveCSS('outline-style', 'none');
      await title.click();
      await expect(
        frame.locator(
          '.canvas-module[data-canvas-component="' + id + '"] > .selection-drag-border',
        ),
      ).toBeVisible();
    }
    await title.click({ position: { x: 35, y: 12 } });
    const input = frame.getByRole('textbox', { name: 'Edit heading directly', exact: true });
    await expect(input).toBeFocused();
    expect(await fieldCaret(input)).toBeLessThan(text.title.length);
    await input.fill('A dashboard keepsake');
    await input.press('ControlOrMeta+Enter');
    // Selecting another column stays at the entered hierarchy instead of picking its text.
    const last = root.children[2];
    const lastTitle = frame
      .locator('.canvas-module[data-canvas-component="' + last.children[0].children[0].id + '"]')
      .getByRole('button', { name: 'Edit heading directly', exact: true });
    await lastTitle.click();
    await page.keyboard.press('Backspace');
    await expect(
      frame.locator('.canvas-module[data-canvas-component="' + last.id + '"]'),
    ).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(
      frame.locator('.canvas-module[data-canvas-component="' + last.id + '"]'),
    ).toBeVisible();
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect(
      frame.locator('.canvas-module[data-canvas-component="' + last.id + '"]'),
    ).toHaveCount(0);
    const firstColumn = frame.locator(
      '.canvas-module[data-canvas-component="' + root.children[0].id + '"]',
    );
    const secondColumn = frame.locator(
      '.canvas-module[data-canvas-component="' + root.children[1].id + '"]',
    );
    const before = (await firstColumn.boundingBox())!;
    const second = (await secondColumn.boundingBox())!;
    expect(Math.abs(before.width - second.width)).toBeLessThan(2);
    const outer = (await frame
      .locator('.canvas-module[data-canvas-component="' + root.id + '"]')
      .boundingBox())!;
    expect(before.width).toBeGreaterThan(outer.width * 0.42);
    await expect(page.locator('.canvas-save-state')).toHaveText('All changes saved');
    const saved = await (await page.request.get('/api/admin/sites/' + site.id)).json();
    expect(saved.draft.pages[0].blocks[0].settings.columns).toBe(2);
    expect(
      saved.draft.pages[0].blocks[0].children.flatMap((b: { children: unknown[] }) => b.children),
    ).toHaveLength(4);
    await page.goto('/sites/' + site.id + '/');
    await expect(page.locator('.module-columns-2')).toHaveCount(1);
  } finally {
    await remove(page, site.id);
  }
});
test('automatic versions group writing; the read-only preview precedes restoration and restoring stays out of version history until another edit', async ({
  page,
}) => {
  test.setTimeout(90000);
  await sign(page);
  const site = blankSite('history-ui-' + crypto.randomUUID().slice(0, 8), 'Versioned notes');
  site.theme.navigationStyle = 'none';
  site.pages[0].blocks = [{ ...newBlock('markdown'), title: '', text: 'Original writing' }];
  expect((await page.request.post('/api/admin/sites', { headers, data: site })).ok()).toBe(true);
  try {
    await page.goto('/studio/sites?site=' + site.id + '&tool=content&editor=content');
    const field = () =>
      page.frameLocator('iframe').getByRole('button', { name: 'Edit text directly', exact: true });
    await field().click();
    const input = () =>
      page.frameLocator('iframe').getByRole('textbox', { name: 'Edit text directly', exact: true });
    await expect(input()).toBeFocused();
    for (const value of ['First saved writing', 'Second saved writing']) {
      await input().fill(value);
      await expect(page.locator('.canvas-save-state')).toHaveText('All changes saved');
      await expect
        .poll(
          async () =>
            (await (await page.request.get('/api/admin/sites/' + site.id)).json()).draft.pages[0]
              .blocks[0].text,
        )
        .toBe(value);
    }
    await input().press('ControlOrMeta+Enter');
    const endpoint = '/api/admin/sites/' + site.id + '/versions';
    expect((await (await page.request.get(endpoint)).json()).versions).toHaveLength(2);
    await page.getByRole('button', { name: 'File', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Version history', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Version history', exact: true })).toBeVisible();
    await expect(
      page.getByRole('navigation', { name: 'Document workflow' }).locator('[aria-current]'),
    ).toHaveCount(0);
    await page.locator('.document-version[data-version="1"]').click();
    await expect(
      page
        .frameLocator('iframe[title="Saved version preview"]')
        .getByText('Original writing', { exact: true }),
    ).toBeVisible();
    expect(
      (await (await page.request.get('/api/admin/sites/' + site.id)).json()).draft.pages[0]
        .blocks[0].text,
    ).toBe('Second saved writing');
    const restore = page.getByRole('button', { name: 'Restore this version', exact: true });
    const snapshot = await page.request.get(
      '/studio/sites/' + site.id + '/preview?version=1&presentation=1',
    );
    expect(snapshot.headers()['x-frame-options']).toBe('SAMEORIGIN');
    expect(snapshot.headers()['content-security-policy']).toContain("script-src 'none'");
    const current = await page.request.get('/studio/sites/' + site.id + '/preview');
    expect(current.headers()['x-frame-options']).toBe('DENY');
    await expect(restore).toBeEnabled();
    await page.screenshot({ path: test.info().outputPath('version-history-desktop.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await restore.scrollIntoViewIfNeeded();
    await expect(restore).toBeInViewport();
    await page.screenshot({ path: test.info().outputPath('version-history-mobile.png') });
    await page.setViewportSize({ width: 1280, height: 720 });
    page.once('dialog', (dialog) => dialog.accept());
    await restore.click();
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    await expect(field()).toContainText('Original writing');
    const restored = await (await page.request.get('/api/admin/sites/' + site.id)).json();
    expect((await (await page.request.get(endpoint)).json()).versions).toHaveLength(2);
    await page.reload();
    await expect(field()).toContainText('Original writing');
    await expect(page.locator('.canvas-save-state')).toHaveText('All changes saved');
    expect((await (await page.request.get(endpoint)).json()).versions).toHaveLength(2);
    await field().click();
    await input().fill('A new direction');
    await expect
      .poll(
        async () => (await (await page.request.get('/api/admin/sites/' + site.id)).json()).revision,
      )
      .toBeGreaterThan(restored.revision);
    expect((await (await page.request.get(endpoint)).json()).versions).toHaveLength(3);
  } finally {
    await remove(page, site.id);
  }
});
