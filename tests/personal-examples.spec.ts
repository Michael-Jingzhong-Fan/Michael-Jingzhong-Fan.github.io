import { test, expect, type Page, type Locator } from '@playwright/test';
import { ownerKey } from './support/config';
import { buildBlogKit } from '../lib/blog-kits';
import { starterFiles } from '../lib/project-files';
const origin = 'http://127.0.0.1:3000';
// CodeMirror owns contenteditable DOM. Use real editing keys instead of replacing
// its DOM with fill(), which can synthesize a trailing paragraph in split views.
async function writeCode(editor: Locator, text: string) {
  await editor.click();
  await editor.press('ControlOrMeta+a');
  await editor.pressSequentially(text);
}

test.use({ actionTimeout: 15000 });
async function login(page: Page) {
  expect(
    (
      await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } })
    ).ok(),
  ).toBe(true);
}
async function cleanup(page: Page, id: string) {
  const r = await page.request.get('/api/admin/sites/' + id);
  if (!r.ok()) return;
  const { revision } = await r.json();
  await page.request.post(`/api/admin/sites/${id}/unpublish`, {
    headers: { origin },
    data: { revision },
  });
  await page.request.delete(`/api/admin/sites/${id}?revision=${revision}`, { headers: { origin } });
}
test('filled examples are reachable from Studio and reuse real music, recipe, palace and window components', async ({
  page,
  browser,
  browserName,
}) => {
  test.setTimeout(180000);
  await login(page);
  let id = '';
  try {
    await page.goto('/studio');
    await page.getByRole('link', { name: 'Explore template examples ↗', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Try a space before making it yours.', exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Finding your example workspace…', { exact: true })).toHaveCount(0);
    const fresh = page.getByText('Make a fresh test copy', { exact: true });
    if (await fresh.count()) await fresh.click();
    await page.getByRole('button', { name: 'Create filled examples', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: /examples are ready/i })).toBeVisible({
      timeout: 60000,
    });
    const href = await page
      .getByRole('link', { name: 'Open complete example website ↗' })
      .getAttribute('href');
    id = href!.split('/')[3];
    await page.getByRole('link', { name: 'Try Music reviews ↗', exact: true }).click();
    await expect(page.locator('audio')).toHaveAttribute('preload', 'none');
    await page.getByRole('button', { name: 'Details & activity', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('A note attached to the first second');
    await expect(dialog.getByRole('button', { name: /0:01/ })).toBeVisible();
    await expect(dialog).toContainText('Keep a little light for the way back home.');
    await page.keyboard.press('Escape');
    await page.goto(`/studio/sites/${id}/preview/recipes`);
    await expect(page.getByText('[Sample] Rosemary flatbread', { exact: true })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Start timer', exact: true }).first(),
    ).toBeVisible();
    await page.goto(`/studio/sites/${id}/preview/journal`);
    await expect(page.getByRole('heading', { name: 'Things to keep', exact: true })).toBeVisible();
    await page.goto(`/studio/sites/${id}/preview/palace`);
    await expect(page.locator('canvas')).toHaveCount(0);
    await page
      .getByRole('button', { name: 'Inspect memory: [Sample] A small stone', exact: true })
      .click();
    await expect(page.getByRole('dialog')).toContainText('An ordinary object');
    await expect(page.getByRole('link', { name: 'Open memory page ↗' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Step inside ↗', exact: true }).click();
    if (browserName === 'firefox') {
      // This Cloud Firefox has no software WebGL context; the same memories
      // must remain usable through the deliberate non-3D fallback.
      await expect
        .poll(
          async () =>
            (await page.locator('canvas').count()) > 0 ||
            (await page
              .getByText(
                '3D isn’t available on this device. The memory list below opens the same stories.',
                { exact: true },
              )
              .isVisible()),
          { timeout: 30000 },
        )
        .toBe(true);
    } else await expect(page.locator('canvas')).toHaveCount(1, { timeout: 30000 });
    await page.getByRole('button', { name: 'Leave 3D view' }).click();
    await page.goto(`/studio/sites/${id}/preview/panels`);
    const scratch = page.getByRole('textbox', { name: 'Text editor', exact: true }).first();
    await scratch.fill('A thought that survives minimising');
    await page.getByRole('button', { name: 'Minimise Scratchpad', exact: true }).click();
    await page.getByRole('button', { name: 'Restore Scratchpad', exact: true }).click();
    await expect(scratch).toContainText('A thought that survives');
    await page.getByRole('button', { name: 'Show Reference notes', exact: true }).click();
    const handle = page.getByRole('button', { name: 'Move Reference notes', exact: true }),
      before = await handle.boundingBox();
    await handle.hover();
    await page.mouse.down();
    await page.mouse.move(before!.x + 60, before!.y + 55, { steps: 6 });
    await page.mouse.up();
    const after = await handle.boundingBox();
    expect(after!.x).toBeGreaterThan(before!.x);
    await page.getByRole('button', { name: 'Maximise Reference notes', exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(
      page.getByRole('button', { name: 'Maximise Reference notes', exact: true }),
    ).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({ path: test.info().outputPath('panels-mobile.png') });
    const anon = await browser.newContext();
    try {
      const sources = (await (await page.request.get(`/api/admin/sites/${id}/resources`)).json())
        .resources;
      for (const source of sources)
        expect((await anon.request.get(`/api/sites/${id}/resources/${source.id}`)).status()).toBe(
          401,
        );
      expect((await anon.request.get(`/api/sites/${id}`)).status()).toBe(404);
    } finally {
      await anon.close();
    }
    const current = await (await page.request.get('/api/admin/sites/' + id)).json();
    current.draft.description = 'My edited personal playground';
    expect(
      (
        await page.request.put('/api/admin/sites/' + id, {
          headers: { origin },
          data: { revision: current.revision, definition: current.draft },
        })
      ).ok(),
    ).toBe(true);
    page.once('dialog', (d) => d.accept());
    await page.goto('/studio/examples');
    await expect(
      page.getByRole('link', { name: 'Open complete example website ↗' }),
    ).toHaveAttribute('href', href!);
  } finally {
    if (id) await cleanup(page, id);
  }
});
test('IDE workspace preserves buffers across tabs and reload, shares split editors and handles real stale revisions', async ({
  page,
}) => {
  test.setTimeout(120000);
  await login(page);
  const id = 'ide-test-' + Date.now(),
    kit = buildBlogKit(id, 'Writing workbench', 'editor-workspace');
  try {
    const payload = {
      ...kit,
      resources: kit.resources.map((r) => ({ ...r, records: starterFiles })),
    };
    const create = await page.request.post('/api/admin/site-kits', {
      headers: { origin },
      data: payload,
    });
    expect(create.ok(), await create.text()).toBe(true);
    await page.goto(`/studio/sites/${id}/preview/`);
    await page.getByRole('button', { name: 'README.md', exact: true }).click();
    const editor = () =>
      page.getByRole('textbox', { name: 'Edit README.md in editor 1', exact: true });
    await writeCode(editor(), 'An unsaved thought');
    await expect(editor()).toContainText('An unsaved thought');
    await expect
      .poll(async () =>
        page.evaluate(() =>
          Object.values(localStorage).some((v) => v.includes('An unsaved thought')),
        ),
      )
      .toBe(true);
    page.once('dialog', (d) => d.accept());
    await page.reload();
    await expect(editor()).toContainText('An unsaved thought');
    await page.getByText('Arrange workspace', { exact: true }).click();
    await page.getByRole('button', { name: 'Split editor', exact: true }).click();
    await expect(
      page.getByRole('textbox', { name: 'Edit README.md in editor 2', exact: true }),
    ).toContainText('An unsaved thought');
    await writeCode(editor(), 'Shared across the two editors');
    await expect(
      page.getByRole('textbox', { name: 'Edit README.md in editor 2', exact: true }),
    ).toContainText('Shared across');
    await page.getByRole('button', { name: 'Save file', exact: true }).click();
    await expect(page.getByRole('status', { name: 'File operation' })).toHaveText(
      'Saved README.md',
    );
    const data = await (
      await page.request.get(`/api/sites/${id}/resources/${kit.resources[0].id}/files`)
    ).json();
    const saved = data.records.find(
      (f: { values: { path: string } }) => f.values.path === 'README.md',
    );
    expect(saved.body).toBe('Shared across the two editors');
    await writeCode(editor(), 'Keep this local conflict draft');
    const remote = await page.request.put(
      `/api/admin/sites/${id}/resources/${kit.resources[0].id}/records/${saved.id}`,
      {
        headers: { origin },
        data: {
          revision: saved.revision,
          record: { title: saved.title, body: 'A remote revision', values: saved.values },
        },
      },
    );
    expect(remote.ok()).toBe(true);
    await page.getByRole('button', { name: 'Save file', exact: true }).click();
    await expect(page.locator('.ide-workspace [role=alert]')).toContainText('changed');
    await expect(editor()).toContainText('Keep this local conflict draft');
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'File actions', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Reload saved file', exact: true }).click();
    await expect(editor()).toContainText('A remote revision');
    await page.getByRole('button', { name: 'New file', exact: true }).click();
    await page.getByRole('textbox', { name: 'File path', exact: true }).fill('notes/new.md');
    await page.getByRole('button', { name: 'Create file', exact: true }).click();
    await expect(page.getByRole('status', { name: 'File operation' })).toHaveText(
      'Created notes/new.md',
    );
    const work = page.locator('.ide-workspace');
    await work.evaluate((el) => (el.scrollTop = el.scrollHeight));
    const toolbar = await work.locator('.workspace-toolbar').boundingBox(),
      bounds = await work.boundingBox();
    expect(toolbar!.y).toBeGreaterThanOrEqual(bounds!.y);
    expect(toolbar!.y).toBeLessThan(bounds!.y + 30);
    await work.getByRole('button', { name: 'Quick open', exact: true }).click();
    const quick = page.getByRole('dialog', { name: 'Quick open file', exact: true });
    await quick.getByRole('searchbox', { name: 'Find a file', exact: true }).fill('README.md');
    await quick.getByRole('searchbox', { name: 'Find a file', exact: true }).press('ArrowDown');
    await expect(quick.getByRole('button', { name: 'README.md', exact: true })).toBeFocused();
    await quick.getByRole('button', { name: 'README.md', exact: true }).press('ArrowUp');
    await expect(quick.getByRole('searchbox', { name: 'Find a file', exact: true })).toBeFocused();
    await quick.getByRole('searchbox', { name: 'Find a file', exact: true }).press('Enter');
    await expect(quick).not.toBeVisible();
    await expect(editor()).toContainText('A remote revision');
    const separator = page.getByRole('separator').first();
    await separator.focus();
    const old = Number(await separator.getAttribute('aria-valuenow'));
    await separator.press('ArrowRight');
    expect(Number(await separator.getAttribute('aria-valuenow'))).toBe(old + 5);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({ path: test.info().outputPath('ide-mobile.png') });
  } finally {
    await cleanup(page, id);
  }
});
