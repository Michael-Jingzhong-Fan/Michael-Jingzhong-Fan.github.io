import { test, expect } from '@playwright/test';
import { blankSite, newBlock } from '../lib/site-builder';
import { ownerKey } from './support/config';
const origin = 'http://127.0.0.1:3000';
test('rooms and graph edit the same real hierarchy and links; published navigation and embed privacy follow the saved document', async ({
  page,
  browser,
  browserName,
}) => {
  test.setTimeout(120000);
  await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } });
  const id = 'page-palace-' + crypto.randomUUID().slice(0, 8),
    site = blankSite(id, 'Spatial notebook');
  site.pages[0].blocks = [
    { ...newBlock('markdown'), title: 'Welcome', text: 'A memory of the first room.' },
  ];
  site.pages.push(
    {
      ...structuredClone(site.pages[0]),
      id: 'review',
      title: 'Review',
      path: '/review',
      blocks: [
        { ...newBlock('markdown'), title: 'Selected excerpt', text: 'Chosen representation' },
        { ...newBlock('markdown'), title: 'Other content', text: 'Must not be embedded' },
      ],
    },
    {
      ...structuredClone(site.pages[0]),
      id: 'notebook',
      title: 'Notebook',
      path: '/notebook',
      blocks: [],
    },
  );
  const created = await page.request.post('/api/admin/sites', { headers: { origin }, data: site });
  expect(created.ok(), await created.text()).toBe(true);
  try {
    await page.goto('/studio/sites?site=' + id + '&tool=pages');
    await page.getByRole('button', { name: 'Memory palace', exact: true }).click();
    const palace = page.getByRole('region', { name: 'Website memory palace', exact: true });
    await palace.getByRole('button', { name: 'Floor plan', exact: true }).click();
    await expect(page.locator('.builder-fields')).toBeHidden();
    await palace.getByRole('button', { name: 'Enter Review', exact: true }).click();
    await expect(palace.getByRole('combobox', { name: 'Selected page', exact: true })).toHaveValue(
      'review',
    );
    await expect(palace.locator('.page-room-caption')).toContainText('Level 1');
    await page.getByRole('button', { name: 'Hierarchy', exact: true }).click();
    await expect(
      page
        .getByRole('navigation', { name: 'Website pages', exact: true })
        .locator('[aria-current="page"]'),
    ).toContainText('Review');
    await page.getByRole('button', { name: 'Connection graph', exact: true }).click();
    const graph = page.getByRole('region', { name: 'Page connection graph', exact: true });
    await expect(
      graph.getByRole('button', { name: 'Select room: Review', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await graph
      .getByRole('button', { name: 'Select room: Review', exact: true })
      .dragTo(graph.getByRole('button', { name: 'Select room: Notebook', exact: true }));
    await expect(
      graph.locator('[data-kind="child"][data-from="notebook"][data-to="review"]'),
    ).toHaveCount(1);
    await expect(palace.getByRole('combobox', { name: 'Parent page', exact: true })).toHaveValue(
      'notebook',
    );
    await page.getByRole('button', { name: 'Memory palace', exact: true }).click();
    await palace
      .getByRole('combobox', { name: 'Parent page', exact: true })
      .selectOption(site.pages[0].id);
    await expect(palace.locator('.page-room-caption')).toContainText('Level 1');
    await page.getByRole('button', { name: 'Connection graph', exact: true }).click();
    await expect(
      graph.locator('[data-kind="child"][data-from="notebook"][data-to="review"]'),
    ).toHaveCount(0);
    await expect(graph.locator('[data-kind="child"][data-to="review"]')).toHaveAttribute(
      'data-from',
      site.pages[0].id,
    );
    await palace
      .getByRole('combobox', { name: 'Parent page', exact: true })
      .selectOption('notebook');
    await palace
      .getByRole('combobox', { name: 'Selected page', exact: true })
      .selectOption(site.pages[0].id);
    await palace
      .getByRole('combobox', { name: 'Link this page to', exact: true })
      .selectOption('review');
    await palace.getByRole('button', { name: 'Add page link', exact: true }).click();
    await expect(graph.locator('[data-kind="link"][data-to="review"]')).toHaveCount(1);
    await page.getByRole('button', { name: 'Memory palace', exact: true }).click();
    await expect(palace.getByRole('button', { name: 'Enter Review', exact: true })).toBeVisible();
    if (browserName === 'chromium') {
      await palace.getByRole('button', { name: '3D room', exact: true }).click();
      await expect(palace.locator('canvas')).toBeVisible();
      await palace.locator('.palace-portal-label').filter({ hasText: 'Review' }).click();
      await expect(palace.locator('.page-room-caption')).toContainText('Level 2');
      await expect(palace.locator('canvas')).toBeVisible();
      await palace.getByRole('button', { name: 'Floor plan', exact: true }).click();
    } else await palace.getByRole('button', { name: 'Enter Review', exact: true }).click();
    await palace
      .getByText('What this page shows when embedded or placed in the palace', { exact: true })
      .click();
    await palace
      .getByRole('combobox', { name: 'Default presentation', exact: true })
      .selectOption('component');
    await palace
      .getByRole('combobox', { name: 'Representative component', exact: true })
      .selectOption(site.pages[1].blocks[0].id);
    await page.keyboard.press('ControlOrMeta+s');
    await expect(page.locator('.builder-save-state')).toContainText('All changes saved');
    const saved = await (await page.request.get('/api/admin/sites/' + id)).json();
    expect(saved.publishedRevision).toBeNull();
    expect(saved.draft.pages[1].path).toBe('/notebook/review');
    expect(saved.draft.pages[0].blocks.at(-1).settings.pageId).toBe('review');
    expect(saved.draft.pages[0].blocks.at(-1).href).toBe('/notebook/review');
    await page.reload();
    await page.getByRole('button', { name: 'Connection graph', exact: true }).click();
    await expect(
      graph.locator('[data-kind="child"][data-from="notebook"][data-to="review"]'),
    ).toHaveCount(1);
    await palace
      .getByRole('combobox', { name: 'Selected page', exact: true })
      .selectOption('review');
    await palace.getByText('Embedded preview', { exact: true }).click();
    await palace.getByRole('button', { name: 'Open embedded preview', exact: true }).click();
    await expect(
      palace.frameLocator('iframe').getByText('Chosen representation', { exact: true }),
    ).toBeVisible();
    await expect(
      palace.frameLocator('iframe').getByText('Must not be embedded', { exact: true }),
    ).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await page.screenshot({ path: test.info().outputPath('connections-mobile.png') });
    await page.setViewportSize({ width: 1280, height: 720 });
    await palace.getByRole('button', { name: 'Edit this page', exact: true }).click();
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    const result = await page.request.put(`/api/admin/sites/${id}/sharing`, {
      headers: { origin },
      data: { visibility: 'public' },
    });
    expect(result.ok(), await result.text()).toBe(true);
    const latest = structuredClone(saved.draft);
    latest.pages[1].blocks[0].text = 'Updated shared excerpt';
    expect(
      (
        await page.request.put('/api/admin/sites/' + id, {
          headers: { origin },
          data: { revision: saved.revision, definition: latest },
        })
      ).ok(),
    ).toBe(true);
    const visitor = await browser.newContext({ baseURL: origin });
    try {
      const publicPresentation = await visitor.request.get(
        `/sites/${id}/notebook/review?presentation=1`,
      );
      expect(publicPresentation.headers()['x-frame-options']).toBe('SAMEORIGIN');
      expect(await publicPresentation.text()).not.toContain('Chosen representation');
      expect(await publicPresentation.text()).not.toContain('Must not be embedded');
      expect(await publicPresentation.text()).toContain('Updated shared excerpt');
      const publicPage = await visitor.newPage();
      await publicPage.goto('/sites/' + id);
      await publicPage.getByRole('link', { name: 'Review ↗', exact: true }).click();
      await expect(publicPage).toHaveURL(new RegExp('/notebook/review$'));
      await publicPage
        .getByText('Explore this website as a memory palace', { exact: true })
        .click();
      await expect(publicPage.locator('.page-room-caption')).toContainText('Level 2');
      await publicPage.getByRole('button', { name: 'Floor plan', exact: true }).click();
      await publicPage.getByRole('button', { name: 'Enter Notebook', exact: true }).click();
      await expect(publicPage.locator('.page-room-caption')).toContainText('Level 1');
      await expect(publicPage.locator('.page-room-caption')).toBeFocused();
      await expect(publicPage.locator('.page-room-caption')).toBeInViewport();
      const privatePage = await visitor.newPage();
      await privatePage.goto(`/studio/sites/${id}/preview/notebook/review?presentation=1`);
      await expect(privatePage).toHaveURL(origin + '/studio');
      expect((await visitor.request.get('/studio')).headers()['x-frame-options']).toBe('DENY');
    } finally {
      await visitor.close();
    }
  } finally {
    test.info().setTimeout(test.info().timeout + 10000);
    const current = await (await page.request.get('/api/admin/sites/' + id)).json();
    await page.request.post(`/api/admin/sites/${id}/unpublish`, {
      headers: { origin },
      data: { revision: current.revision },
    });
    await page.request.delete(`/api/admin/sites/${id}?revision=${current.revision}`, {
      headers: { origin },
    });
  }
});

test('embedded editors retain unsaved work when closing or switching palace views is cancelled', async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } });
  const id = 'palace-work-' + crypto.randomUUID().slice(0, 8),
    site = blankSite(id, 'Editable preview');
  const { arrangeWebsite } = await import('../lib/website-palace');
  site.pages[0].blocks = [
    {
      ...newBlock('text-editor'),
      title: 'Scratch note',
      settings: { editorText: 'Starting text' },
    },
  ];
  site.pages[0].presentation = { mode: 'component', blockId: site.pages[0].blocks[0].id };
  site.pages.push(
    { ...structuredClone(site.pages[0]), id: 'work', title: 'Work', path: '/work' },
    { ...structuredClone(site.pages[0]), id: 'folder', title: 'Folder', path: '/folder' },
  );
  site.pagePalace = arrangeWebsite(site);
  const created = await page.request.post('/api/admin/sites', { headers: { origin }, data: site });
  expect(created.ok(), await created.text()).toBe(true);
  try {
    await page.goto('/studio/sites?site=' + id + '&tool=pages');
    await page.getByRole('button', { name: 'Memory palace', exact: true }).click();
    const palace = page.getByRole('region', { name: 'Website memory palace' });
    await palace.getByRole('button', { name: 'Floor plan', exact: true }).click();
    await palace.getByRole('combobox', { name: 'Selected page', exact: true }).selectOption('work');
    await palace.getByText('Embedded preview', { exact: true }).click();
    await page.getByRole('button', { name: 'Open embedded preview', exact: true }).click();
    const frame = page.frameLocator('iframe');
    const editor = frame.getByRole('textbox', { name: 'Text editor', exact: true });
    await editor.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText('Unsaved work');
    await expect(editor).toContainText('Unsaved work');
    const previewUrl = await palace.locator('iframe').getAttribute('src');
    await palace.getByRole('combobox', { name: 'Parent page', exact: true }).selectOption('folder');
    await expect(palace.locator('iframe')).toHaveAttribute('src', previewUrl!);
    await expect(editor).toContainText('Unsaved work');
    page.once('dialog', (dialog) => dialog.dismiss());
    await page.getByRole('button', { name: 'Pages', exact: true }).click();
    await expect(editor).toContainText('Unsaved work');
    await page.getByText('File', { exact: true }).click();
    await page.getByRole('menuitem', { name: 'Share…', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Share document' })).toBeVisible();
    await page.getByRole('button', { name: 'Close sharing' }).click();
    await expect(editor).toContainText('Unsaved work');
    page.once('dialog', (dialog) => dialog.dismiss());
    await page.getByRole('button', { name: 'Hierarchy', exact: true }).click();
    await expect(editor).toContainText('Unsaved work');
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Close embedded preview', exact: true }).click();
    await expect(page.locator('iframe')).toHaveCount(0);
  } finally {
    test.info().setTimeout(test.info().timeout + 10000);
    const saved = await (await page.request.get('/api/admin/sites/' + id)).json();
    await page.request.delete(`/api/admin/sites/${id}?revision=${saved.revision}`, {
      headers: { origin },
    });
  }
});
