import {
  closePageEditor,
  openBuilderTools,
  openPageCanvas,
  rememberContentView,
} from './support/editor';
import { test, expect, type Locator, type Page, type APIRequestContext } from '@playwright/test';
import { ownerKey } from './support/config';
import { blankSite } from '../lib/site-builder';
test.beforeEach(async ({ page }) => rememberContentView(page));
const origin = 'http://127.0.0.1:3000';
test.use({ actionTimeout: 15000 });
async function remove(request: APIRequestContext, id: string) {
  const r = await request.get('/api/admin/sites/' + id);
  if (r.ok()) {
    const revision = (await r.json()).revision;
    await request.post(`/api/admin/sites/${id}/unpublish`, {
      headers: { origin },
      data: { revision },
    });
    await request.delete(`/api/admin/sites/${id}?revision=${revision}`, { headers: { origin } });
  }
}
async function open(page: Page, id: string) {
  await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } });
  const site = blankSite(id, 'Design workflow');
  expect(
    (await page.request.post('/api/admin/sites', { headers: { origin }, data: site })).ok(),
  ).toBe(true);
  await page.goto('/studio/sites?site=' + id);
  await expect(page.getByRole('button', { name: 'Layout', exact: true })).toHaveAttribute(
    'aria-current',
    'step',
  );
  await openPageCanvas(page);
  await expect(page.getByRole('tab', { name: 'Page shape', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  return site;
}
async function dragToRightDock(page: Page, source: Locator, target: Locator) {
  await source.scrollIntoViewIfNeeded();
  const start = await source.boundingBox();
  expect(start).toBeTruthy();
  await page.mouse.move(start!.x + start!.width / 2, start!.y + start!.height / 2);
  await page.mouse.down();
  await page.mouse.move(start!.x + start!.width / 2 + 12, start!.y + start!.height / 2 + 8, {
    steps: 5,
  });
  await page.waitForTimeout(180);
  const end = (await target.boundingBox())!;
  await page.mouse.move(end.x + end.width * 0.85, end.y + 80, { steps: 30 });
  const rail = target.locator('[data-frame-edge="right"]');
  await expect(rail).toBeVisible();
  const r = (await rail.boundingBox())!;
  await page.mouse.move(r.x + r.width / 2, r.y + 60, { steps: 10 });
  await page.mouse.move(r.x + r.width / 2 + 1, r.y + 61);
  await page.waitForTimeout(180);
  await page.mouse.up();
}

test('layout-first authoring supports categorized dragging, edge snapping, context actions and real publication', async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  const id = 'design-' + Date.now();
  await open(page, id);
  try {
    page.once('dialog', (d) => d.accept());
    await page
      .locator('.layout-preset')
      .filter({ has: page.getByText('Dashboard', { exact: true }) })
      .click();
    const frame = page.frameLocator('iframe');
    await expect(frame.locator('.navigation-dock[data-edge="top"]')).toHaveCount(1);
    await expect(frame.locator('.navigation-dock[data-edge="left"]')).toHaveCount(1);
    await test
      .info()
      .attach('desktop-canvas', { body: await page.screenshot(), contentType: 'image/png' });
    await page
      .getByRole('combobox', { name: 'Component category', exact: true })
      .selectOption('navigation');
    const card = page.getByRole('button', { name: 'Drag Navigation dock', exact: true });
    await dragToRightDock(page, card, frame.locator('.canvas-page'));
    const nav = frame.locator('.navigation-dock[data-edge="right"]');
    await expect(nav).toHaveCount(1);
    await expect(nav).toHaveClass(/navigation-vertical/);
    await nav.click({ button: 'right' });
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    await nav.click({ button: 'right' });
    await expect(page.getByRole('menu', { name: 'Component actions' })).toBeVisible();
    await page.getByRole('menuitem', { name: 'Snap to bottom edge', exact: true }).click();
    await expect(frame.locator('.navigation-dock[data-edge="bottom"]')).toHaveCount(1);
    await expect(frame.locator('.navigation-dock[data-edge="bottom"]')).toHaveClass(
      /navigation-horizontal/,
    );
    await page.getByRole('button', { name: 'Open layout tools', exact: true }).click();
    await page.getByRole('button', { name: 'Add a box', exact: true }).click();
    await expect(frame.getByRole('textbox', { name: 'Write in this box' })).toBeFocused();
    await page.keyboard.type('A new heading');
    await frame
      .getByRole('textbox', { name: 'Edit text directly', exact: true })
      .press('ControlOrMeta+Enter');
    await page.getByRole('combobox', { name: 'Text style', exact: true }).selectOption('heading');
    await expect(frame.locator('.text-style-heading')).toHaveCount(4);
    await page.getByRole('button', { name: 'Page actions', exact: true }).click();
    await page.getByRole('button', { name: 'Customise this page’s layout…', exact: true }).click();
    const added = frame.locator('.text-style-heading').last();
    await added.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Configure component', exact: true }).click();
    await page
      .getByRole('textbox', { name: 'Text / Markdown', exact: true })
      .fill('Dragged into a real section');
    await expect(
      frame.getByRole('heading', { name: 'Dragged into a real section', exact: true }),
    ).toBeVisible();
    await frame
      .getByRole('heading', { name: 'Dragged into a real section', exact: true })
      .click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Duplicate', exact: true }).click();
    await expect(
      frame.getByRole('heading', { name: 'Dragged into a real section', exact: true }),
    ).toHaveCount(2);
    await page.getByRole('button', { name: '↶ Undo', exact: true }).click();
    await expect(
      frame.getByRole('heading', { name: 'Dragged into a real section', exact: true }),
    ).toHaveCount(1);
    await frame
      .getByRole('heading', { name: 'Dragged into a real section', exact: true })
      .getByRole('button', { name: 'Edit text directly', exact: true })
      .click();
    const quick = frame.getByRole('textbox', { name: 'Edit text directly' });
    await quick.fill('Edited directly in the frame');
    await expect(frame.getByRole('button', { name: 'Dictate', exact: true })).toBeVisible();
    await quick.press('ControlOrMeta+Enter');
    await expect(
      frame.getByRole('heading', { name: 'Edited directly in the frame', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: '↶ Undo', exact: true }).click();
    await expect(
      frame.getByRole('heading', { name: 'Dragged into a real section', exact: true }),
    ).toHaveCount(1);
    await closePageEditor(page);
    await page.keyboard.press('ControlOrMeta+s');
    await expect(page.locator('.builder-save-state')).toContainText('All changes saved');
    const record = await (await page.request.get('/api/admin/sites/' + id)).json();
    expect(record.draft.pages[0].frame.navigationStyle).toBe('none');
    const navigation = record.draft.pages[0].blocks.filter(
      (b: { kind: string }) => b.kind === 'navigation',
    );
    expect(
      navigation
        .map((b: { settings: { navigationEdge: string } }) => b.settings.navigationEdge)
        .sort(),
    ).toEqual(['bottom', 'left', 'top']);
    expect((await page.request.get('/api/sites/' + id)).status()).toBe(200);
    expect(
      (
        await page.request.put(`/api/admin/sites/${id}/sharing`, {
          headers: { origin },
          data: { visibility: 'public' },
        })
      ).ok(),
    ).toBe(true);
    const anon = await browser.newContext();
    const publicPage = await anon.newPage();
    try {
      await publicPage.goto('/sites/' + id);
      await expect(publicPage.locator('.site-header')).toHaveCount(0);
      await expect(
        publicPage.getByRole('heading', { name: 'Dragged into a real section', exact: true }),
      ).toBeVisible();
      await expect(publicPage.locator('.surface-left details')).not.toHaveAttribute('open');
      await publicPage.locator('.surface-left summary').click();
      await expect(publicPage.locator('.surface-left details')).toHaveAttribute('open', '');
      await publicPage.setViewportSize({ width: 390, height: 844 });
      expect(
        await publicPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      ).toBe(true);
    } finally {
      await anon.close();
    }
  } finally {
    await remove(page.request, id);
  }
});

test('templates have a visual editor and touch-friendly insertion can create reusable sections', async ({
  page,
}) => {
  test.setTimeout(60000);
  const id = 'touch-design-' + Date.now();
  await open(page, id);
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Mobile', exact: true }).click();
    await page
      .getByRole('group', { name: 'Add and arrange page components' })
      .getByRole('button', { name: 'Presets', exact: true })
      .click();
    await page.getByRole('tab', { name: 'Presets', exact: true }).click();
    await page
      .getByRole('combobox', { name: 'Component category', exact: true })
      .selectOption('structure');
    await page.getByRole('button', { name: 'Add Two boxes', exact: true }).click();
    const frame = page.frameLocator('iframe');
    await expect(frame.locator('.module-layout')).toHaveCount(3);
    await page
      .getByRole('group', { name: 'Add and arrange page components' })
      .getByRole('button', { name: 'Presets', exact: true })
      .click();
    await page.getByRole('button', { name: 'Add Two boxes', exact: true }).click();
    await expect(frame.locator('.module-layout')).toHaveCount(6);
    await frame
      .getByRole('heading', { name: 'Left region', exact: true })
      .first()
      .click({ force: true });
    if (!(await page.getByRole('complementary', { name: 'Design inspector' }).isVisible()))
      await page.getByRole('button', { name: 'Properties', exact: true }).click();
    await page.getByRole('button', { name: 'Actions ⋯', exact: true }).click();
    page.once('dialog', (d) => d.accept('My reusable article'));
    await page.getByRole('menuitem', { name: 'Save as reusable section', exact: true }).click();
    await expect(page.getByRole('status', { name: 'Site operation' })).toContainText(
      'Reusable preset',
    );
    await openBuilderTools(page);
    await expect(page.getByRole('button', { name: 'Page templates', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.getByRole('button', { name: 'Open visual template canvas', exact: true }).click();
    await expect(page.getByText('TEMPLATE DESIGNER', { exact: true })).toBeVisible();
    await page
      .getByRole('group', { name: 'Add and arrange page components' })
      .getByRole('button', { name: 'Presets', exact: true })
      .click();
    await page.getByRole('tab', { name: 'Presets', exact: true }).click();
    await page.getByRole('button', { name: 'Reuse sections', exact: true }).click();
    await expect(
      page
        .locator('.dock-component')
        .filter({ has: page.getByText('My reusable article', { exact: true }) }),
    ).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await closePageEditor(page);
    await page.keyboard.press('ControlOrMeta+s');
    await expect(page.locator('.builder-save-state')).toContainText('All changes saved');
    const record = await (await page.request.get('/api/admin/sites/' + id)).json();
    expect(
      record.draft.templates.some((t: { name: string }) => t.name === 'My reusable article'),
    ).toBe(true);
  } finally {
    await remove(page.request, id);
  }
});

test('portable themes export appearance alone and import into a saved private draft', async ({
  page,
}) => {
  const id = 'theme-design-' + Date.now();
  await open(page, id);
  try {
    await closePageEditor(page);
    await openBuilderTools(page);
    await page.getByRole('button', { name: 'Appearance', exact: true }).click();
    const downloading = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export reusable theme', exact: true }).click();
    const download = await downloading;
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
    const pack = JSON.parse(Buffer.concat(chunks).toString());
    expect(Object.keys(pack).sort()).toEqual(['format', 'schemaVersion', 'theme']);
    expect(pack.format).toBe('in-between-theme');
    pack.theme.accent = '#ccaabb';
    await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles({
      name: 'shared-theme.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(pack)),
    });
    await expect(page.getByRole('status', { name: 'Site operation' })).toContainText(
      'Theme imported',
    );
    await page.keyboard.press('ControlOrMeta+s');
    await expect(page.locator('.builder-save-state')).toContainText('All changes saved');
    const record = await (await page.request.get('/api/admin/sites/' + id)).json();
    expect(record.draft.theme.accent).toBe('#ccaabb');
    expect((await page.request.get('/api/sites/' + id)).status()).toBe(200);
    record.draft.templates.push({
      id: 'frame-only',
      name: 'Frame only',
      navigationStyle: 'none',
      composition: 'stack',
      navigation: [],
      blocks: [],
    });
    record.draft.collections.push({
      id: 'stories',
      name: 'Stories',
      path: '/stories',
      description: '',
      templateId: 'frame-only',
      fields: [],
      items: [
        {
          id: 'a-note',
          title: 'A frame-only article',
          summary: 'The default article remains readable.',
          body: 'A story inside a frame-only template.',
          status: 'published',
          values: {},
        },
      ],
    });
    expect(
      (
        await page.request.put('/api/admin/sites/' + id, {
          headers: { origin },
          data: { revision: record.revision, definition: record.draft },
        })
      ).ok(),
    ).toBe(true);
    expect(
      (
        await page.request.put(`/api/admin/sites/${id}/sharing`, {
          headers: { origin },
          data: { visibility: 'public' },
        })
      ).ok(),
    ).toBe(true);
    await page.goto(`/sites/${id}/stories/a-note`);
    await expect(
      page.getByRole('heading', { name: 'A frame-only article', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('A story inside a frame-only template.', { exact: true }),
    ).toBeVisible();
    await expect(page.locator('.site-header')).toHaveCount(0);
  } finally {
    await remove(page.request, id);
  }
});
