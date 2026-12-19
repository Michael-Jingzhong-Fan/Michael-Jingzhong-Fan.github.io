import { mockDictation } from './support/dictation';
import { test, expect, type Page, type Locator } from '@playwright/test';
import { ownerKey } from './support/config';
import { rememberContentView } from './support/editor';
import { blankSite, newBlock, type SiteDefinition } from '../lib/site-builder';
import { newSection, newText } from '../lib/section-layout';
import { newMagicBox, fillMagicBox } from '../lib/magic-box';
import { removePage } from '../lib/page-navigation';
const headers = { origin: 'http://127.0.0.1:3000' };
async function create(
  page: Page,
  blocks: SiteDefinition['pages'][number]['blocks'],
  header = false,
) {
  await rememberContentView(page);
  expect(
    (await page.request.post('/api/auth/login', { headers, data: { key: ownerKey } })).ok(),
  ).toBe(true);
  const descendants = (items: typeof blocks): typeof blocks =>
    items.flatMap((b) => [b, ...descendants(b.children)]);
  if (descendants(blocks).some((b) => b.imageUrl?.endsWith('000000000001'))) {
    const png = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 240;
      c.height = 120;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#d8b09b';
      ctx.fillRect(0, 0, 240, 120);
      return c.toDataURL().split(',')[1];
    });
    const upload = await page.request.post('/api/admin/media', {
      headers,
      multipart: {
        file: { name: 'memory.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') },
      },
    });
    expect(upload.ok()).toBe(true);
    const url = (await upload.json()).imageUrl;
    for (const b of descendants(blocks)) if (b.imageUrl?.endsWith('000000000001')) b.imageUrl = url;
  }
  const site = blankSite('word-' + crypto.randomUUID().slice(0, 8), 'Editable home');
  if (!header) site.theme.navigationStyle = 'none';
  site.pages[0].blocks = blocks;
  site.pages.push({
    ...structuredClone(site.pages[0]),
    id: 'notes',
    title: 'Notes',
    path: '/notes',
    blocks: [{ ...newText(), text: 'The note' }],
  });
  expect((await page.request.post('/api/admin/sites', { headers, data: site })).ok()).toBe(true);
  await page.goto('/studio/sites?site=' + site.id + '&tool=content&editor=content');
  await expect(page.locator('.design-workbench')).toBeVisible();
  return site;
}
async function record(page: Page, site: SiteDefinition) {
  return (await page.request.get('/api/admin/sites/' + site.id)).json();
}
async function cleanup(page: Page, site: SiteDefinition) {
  const r = await record(page, site);
  await page.request.delete('/api/admin/sites/' + site.id + '?revision=' + r.revision, { headers });
}
async function resize(page: Page, box: Locator, dx: number) {
  const handle = box.locator(':scope > .object-resize-controls button[data-resize-handle="e"]');
  const h = (await handle.boundingBox())!;
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(h.x + h.width / 2 + dx, h.y + h.height / 2, { steps: 12 });
  await page.mouse.up();
}
test('built-in headers are composed; edits and refresh survive real page deletion and page drops add entries', async ({
  page,
}) => {
  test.setTimeout(90000);
  const site = await create(page, [{ ...newText(), text: 'Body writing' }], true);
  try {
    const frame = page.frameLocator('iframe');
    await expect(frame.locator('[data-editor-chrome="header"]')).toHaveCount(0);
    const header = frame
      .locator('.canvas-module')
      .filter({ has: frame.getByText('Editable home', { exact: true }) })
      .first();
    await header.click({ position: { x: 25, y: 25 } });
    await expect(
      page.getByRole('button', { name: 'Refresh page links', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Refresh page links', exact: true }).click();
    await expect
      .poll(async () =>
        (await record(page, site)).draft.pages[0].blocks.some(
          (b: SiteDefinition['pages'][number]['blocks'][number]) => b.settings.siteHeader,
        ),
      )
      .toBe(true);
    const converted = (await record(page, site)).draft as SiteDefinition;
    const menu = converted.pages[0].blocks
      .find((b) => b.settings.siteHeader)!
      .children.find((b) => b.settings.directoryMode)!;
    const entry = menu.children.find((b) => b.settings.linkPageId === 'notes')!;
    const entryNode = frame.locator('.canvas-module[data-canvas-component="' + entry.id + '"]');
    await entryNode.click();
    await entryNode.click();
    const writing = frame.getByRole('textbox', { name: 'Edit text directly', exact: true });
    if (await writing.isVisible()) await writing.press('Escape');
    await expect(entryNode.locator(':scope > .selection-drag-border')).toBeVisible();
    await page.keyboard.press('Delete');
    await expect(entryNode).toHaveCount(0);
    await page.locator('.canvas-page-links summary').click();
    const source = page.locator('.canvas-page-links button').filter({ hasText: 'Notes' });
    const from = (await source.boundingBox())!,
      to = (await header.boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 20 });
    await page.mouse.up();
    await expect
      .poll(async () => {
        const h = (await record(page, site)).draft.pages[0].blocks.find(
          (b: SiteDefinition['pages'][number]['blocks'][number]) => b.settings.siteHeader,
        );
        return h.children
          .find((b: SiteDefinition['pages'][number]['blocks'][number]) => b.settings.directoryMode)
          ?.children.filter(
            (b: SiteDefinition['pages'][number]['blocks'][number]) =>
              b.settings.linkPageId === 'notes',
          ).length;
      })
      .toBe(1);
    const r = await record(page, site);
    const next = removePage(r.draft, 'notes');
    expect(
      (
        await page.request.put('/api/admin/sites/' + site.id, {
          headers,
          data: { revision: r.revision, definition: next },
        })
      ).ok(),
    ).toBe(true);
    await page.reload();
    await expect(frame.getByText('Notes', { exact: true })).toHaveCount(0);
    await frame
      .locator('.canvas-module')
      .filter({ has: frame.getByText('Editable home', { exact: true }) })
      .first()
      .click({ position: { x: 25, y: 25 } });
    await page.getByRole('button', { name: 'Refresh page links', exact: true }).click();
    await expect
      .poll(async () =>
        JSON.stringify((await record(page, site)).draft.pages[0].blocks).includes(
          '"linkPageId":"notes"',
        ),
      )
      .toBe(false);
    await page.screenshot({ path: test.info().outputPath('composed-header.png') });
  } finally {
    await cleanup(page, site);
  }
});
test('inline editing keeps the rendered text geometry; immediate box typing and native undo preserve content', async ({
  page,
}) => {
  const box = fillMagicBox(newMagicBox(), {
    ...newText(),
    text: 'A paragraph that remains in place while editing.',
  });
  const site = await create(page, [box]);
  try {
    const frame = page.frameLocator('iframe'),
      node = frame.locator('.canvas-module[data-canvas-component="' + box.id + '"]'),
      text = frame.getByRole('button', { name: 'Edit text directly', exact: true });
    await frame.locator('body').evaluate(() => document.fonts.ready);
    const before = (await node.boundingBox())!;
    const beforeMetrics = await node.evaluate((el) =>
      [...el.querySelectorAll('p,[data-inline-field],span')].slice(0, 8).map((n) => ({
        tag: n.tagName,
        rect: n.getBoundingClientRect().height,
        display: getComputedStyle(n).display,
        margin: getComputedStyle(n).margin,
        padding: getComputedStyle(n).padding,
        line: getComputedStyle(n).lineHeight,
      })),
    );
    await text.click();
    await text.click();
    const input = frame.getByRole('textbox', { name: 'Edit text directly', exact: true });
    await expect(input).toBeFocused();
    const during = (await node.boundingBox())!;
    const duringMetrics = await node.evaluate((el) =>
      [...el.querySelectorAll('p,[data-inline-field],span')].slice(0, 8).map((n) => ({
        tag: n.tagName,
        rect: n.getBoundingClientRect().height,
        display: getComputedStyle(n).display,
        margin: getComputedStyle(n).margin,
        padding: getComputedStyle(n).padding,
        line: getComputedStyle(n).lineHeight,
      })),
    );
    await test.info().attach('geometry', {
      body: JSON.stringify({ before, during, beforeMetrics, duringMetrics }),
      contentType: 'application/json',
    });
    expect(Math.abs(during.height - before.height)).toBeLessThan(2);
    await input.press('ControlOrMeta+End');
    await page.keyboard.type(' More');
    await expect(input).toContainText('More');
    await input.press('ControlOrMeta+z');
    await expect(input).not.toContainText('More');
    await input.press('ControlOrMeta+Shift+z');
    await expect(input).toContainText('More');
    const edit = (await node.boundingBox())!;
    await input.press('ControlOrMeta+Enter');
    const end = (await node.boundingBox())!;
    expect(Math.abs(edit.height - end.height)).toBeLessThan(2);
    await expect(node.locator('.object-resize-controls').first()).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Insertion scope' })
      .getByRole('button', { name: 'Page', exact: true })
      .click();
    await page.getByRole('button', { name: 'Add a box', exact: true }).click();
    const fresh = frame.getByRole('textbox', { name: 'Write in this box' });
    await expect(fresh).toBeFocused();
    await page.keyboard.type('Immediate writing');
    await expect(
      frame.getByRole('textbox', { name: 'Edit text directly', exact: true }),
    ).toHaveText('Immediate writing');
    await expect.poll(async () => (await record(page, site)).draft.pages[0].blocks.length).toBe(2);
  } finally {
    await cleanup(page, site);
  }
});
test('a media frame resizes independently; Shift-selected frame and image scale together', async ({
  page,
}) => {
  const image = {
    ...newBlock('image'),
    imageUrl: '/api/media/00000000-0000-4000-8000-000000000001',
    settings: { sizing: { width: 60, height: 120 } },
  };
  const box = fillMagicBox(newMagicBox(), image);
  box.settings.sizing = { width: 60 };
  const site = await create(page, [box]);
  try {
    const frame = page.frameLocator('iframe'),
      parent = frame.locator('.canvas-module[data-canvas-component="' + box.id + '"]'),
      child = frame.locator('.canvas-module[data-canvas-component="' + image.id + '"]');
    await parent.click({ position: { x: 2, y: 2 } });
    const initial = (await child.boundingBox())!;
    const outer = (await parent.boundingBox())!;
    await resize(page, parent, 50);
    await expect
      .poll(async () => Math.abs((await child.boundingBox())!.width - initial.width))
      .toBeLessThan(2);
    expect((await parent.boundingBox())!.width).toBeGreaterThan(outer.width + 20);
    await child.click({ position: { x: 40, y: 35 } });
    const parentBounds = (await parent.boundingBox())!;
    await page.keyboard.down('Shift');
    await page.mouse.click(parentBounds.x + parentBounds.width - 2, parentBounds.y + 15);
    await page.keyboard.up('Shift');
    await expect(parent).toHaveAttribute('data-multi-selected', 'true');
    await expect(child).toHaveAttribute('data-multi-selected', 'true');
    const previous = (await child.boundingBox())!.width;
    await resize(page, parent, -50);
    await expect.poll(async () => (await child.boundingBox())!.width).toBeLessThan(previous - 10);
    const stable = (await parent.boundingBox())!.width;
    await expect
      .poll(async () => Math.abs((await parent.boundingBox())!.width - stable))
      .toBeLessThan(2);
    await page.keyboard.press('ControlOrMeta+c');
    await expect(page.getByRole('status').filter({ hasText: /copied/i })).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Insertion scope' })
      .getByRole('button', { name: 'Page', exact: true })
      .click();
    await page.keyboard.press('ControlOrMeta+v');
    await expect.poll(async () => (await record(page, site)).draft.pages[0].blocks.length).toBe(2);
    const pasted = (await record(page, site)).draft.pages[0].blocks;
    expect(
      pasted.every(
        (b: SiteDefinition['pages'][number]['blocks'][number]) =>
          b.kind === 'layout' && b.children.length === 1 && b.children[0].kind === 'image',
      ),
    ).toBe(true);
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(async () => (await record(page, site)).draft.pages[0].blocks.length).toBe(1);
  } finally {
    await cleanup(page, site);
  }
});
test('tight insets move with live exclusion feedback, remain stable, and render the same saved position', async ({
  page,
}) => {
  test.setTimeout(90000);
  const text = {
    ...newText(),
    text: Array(40).fill('Memories belong in a room with words around them.').join(' '),
  };
  const media = fillMagicBox(newMagicBox(), {
    ...newBlock('image'),
    imageUrl: '/api/media/00000000-0000-4000-8000-000000000001',
    settings: { sizing: { width: 100, height: 100 } },
  });
  media.settings.textWrap = 'tight';
  media.settings.wrapPosition = { x: 0, y: 40 };
  media.settings.sizing = { width: 35 };
  const root = newSection();
  root.settings.textFlow = true;
  root.settings.boxContent = true;
  root.children = [media, text];
  const site = await create(page, [root]);
  try {
    const frame = page.frameLocator('iframe'),
      node = frame.locator('.canvas-module[data-canvas-component="' + media.id + '"]');
    await expect(frame.locator('.text-flow-exclusion')).toHaveCount(1);
    await node.click({ position: { x: 2, y: 2 } });
    await node.click({ position: { x: 2, y: 2 } });
    const before = (await node.boundingBox())!;
    const border = node.locator(':scope > .selection-drag-border');
    const r = (await border.boundingBox())!;
    await page.mouse.move(r.x + r.width / 4, r.y + 1);
    await page.mouse.down();
    await page.mouse.move(r.x + r.width / 4 + 118, r.y + 81, { steps: 14 });
    const during = (await node.boundingBox())!;
    expect(during.x).toBeGreaterThan(before.x + 30);
    expect(during.y).toBeGreaterThan(before.y + 25);
    await page.mouse.up();
    await expect
      .poll(
        async () =>
          (await record(page, site)).draft.pages[0].blocks[0].children[0].settings.wrapPosition?.y,
      )
      .toBeGreaterThan(40);
    const first = (await node.boundingBox())!;
    const samples = await node.evaluate(async (el) => {
      const samples: number[] = [];
      for (let i = 0; i < 40; i++) {
        await new Promise(requestAnimationFrame);
        samples.push(el.getBoundingClientRect().width);
      }
      return samples;
    });
    expect(Math.max(...samples) - Math.min(...samples)).toBeLessThan(2);
    await page.keyboard.press('ControlOrMeta+s');
    await expect(page.locator('.canvas-save-state')).toHaveText('All changes saved');
    const after = (await node.boundingBox())!;
    expect(Math.abs(first.width - after.width)).toBeLessThan(2);
    await page.screenshot({ path: test.info().outputPath('tight-editing.png') });
    await page.goto('/studio/sites/' + site.id + '/preview');
    await expect(page.locator('[data-flow-inset]')).toHaveCount(1);
    await page.screenshot({ path: test.info().outputPath('tight-preview.png') });
  } finally {
    await cleanup(page, site);
  }
});

test('dictation keeps the in-place editing target mounted and inserts a reviewed transcript with native undo', async ({
  page,
}) => {
  await mockDictation(page);
  const text = { ...newText(), text: 'My note: ' };
  const box = fillMagicBox(newMagicBox(), text);
  const site = await create(page, [box]);
  try {
    const frame = page.frameLocator('iframe');
    const field = frame.getByRole('button', { name: 'Edit text directly', exact: true });
    await field.click();
    await field.click();
    const input = frame.getByRole('textbox', { name: 'Edit text directly', exact: true });
    await input.press('ControlOrMeta+End');
    await frame.getByRole('button', { name: 'Dictate', exact: true }).click();
    await frame.getByRole('button', { name: 'Record voice', exact: true }).click();
    await frame.getByRole('button', { name: 'Stop recording', exact: true }).click();
    await frame.getByRole('button', { name: 'Transcribe recording', exact: true }).click();
    await frame.getByLabel('Review transcript').fill('A dictated memory.');
    await expect(input).toHaveCount(1);
    await frame.getByRole('button', { name: 'Insert transcript', exact: true }).click();
    await expect(input).toContainText('A dictated memory.');
    await input.press('ControlOrMeta+z');
    await expect(input).not.toContainText('A dictated memory.');
    await input.press('ControlOrMeta+Shift+z');
    await expect(input).toContainText('A dictated memory.');
    await input.press('Escape');
    await expect
      .poll(async () => (await record(page, site)).draft.pages[0].blocks[0].children[0].text)
      .toContain('A dictated memory.');
  } finally {
    await cleanup(page, site);
  }
});
