import { expect } from './support/fields';
import { test, type Page, type Locator } from '@playwright/test';
import { ownerKey } from './support/config';
import { rememberContentView } from './support/editor';
import { blankSite, type SiteDefinition } from '../lib/site-builder';
import { newMagicBox, pageView } from '../lib/magic-box';
import { newSection, newText } from '../lib/section-layout';
const origin = 'http://127.0.0.1:3000',
  headers = { origin };
async function open(
  page: Page,
  blocks: SiteDefinition['pages'][number]['blocks'],
  mode: 'design' | 'content' = 'content',
) {
  await rememberContentView(page);
  expect(
    (await page.request.post('/api/auth/login', { headers, data: { key: ownerKey } })).ok(),
  ).toBe(true);
  const site = blankSite('scope-' + crypto.randomUUID().slice(0, 8), 'Scope test');
  site.theme.navigationStyle = 'none';
  site.pages[0].blocks = blocks;
  site.pages.push({
    ...structuredClone(site.pages[0]),
    id: 'notes',
    path: '/notes',
    title: 'Notes',
    blocks: [{ ...newText(), text: 'A linked note' }],
  });
  expect((await page.request.post('/api/admin/sites', { headers, data: site })).ok()).toBe(true);
  await page.goto(
    '/studio/sites?site=' +
      site.id +
      '&tool=' +
      (mode === 'design' ? 'design' : 'content') +
      '&editor=' +
      (mode === 'design' ? 'layout' : mode),
  );
  await expect(page.locator('.design-workbench')).toBeVisible({ timeout: 20000 });
  return site;
}
async function saved(page: Page, site: SiteDefinition) {
  return (await (await page.request.get('/api/admin/sites/' + site.id)).json())
    .draft as SiteDefinition;
}
async function close(page: Page, site: SiteDefinition) {
  const r = await (await page.request.get('/api/admin/sites/' + site.id)).json();
  await page.request.delete('/api/admin/sites/' + site.id + '?revision=' + r.revision, { headers });
}
async function objectDrop(
  target: Locator,
  siteId: string,
  block: ReturnType<typeof newText>,
  edge: 'center' | 'after' = 'center',
) {
  await target.evaluate(
    (el, { siteId, block, edge }) => {
      const w = el.ownerDocument.defaultView!,
        r = el.getBoundingClientRect(),
        data = new w.DataTransfer();
      data.setData('application/x-in-between-object', JSON.stringify({ siteId, block }));
      for (const type of ['dragover', 'drop'])
        el.dispatchEvent(
          new w.DragEvent(type, {
            bubbles: true,
            cancelable: true,
            dataTransfer: data,
            clientX: r.left + r.width / 2,
            clientY: edge === 'after' ? r.bottom - 2 : r.top + r.height / 2,
          }),
        );
    },
    { siteId, block, edge },
  );
}
test('insertion follows the entered scope and a selectable group moves on the first press-and-drag', async ({
  page,
}) => {
  test.setTimeout(90000);
  const root = newSection(),
    a = newSection(),
    b = newSection();
  a.title = 'First group';
  b.title = 'Second group';
  a.children = [{ ...newText(), text: 'First writing' }];
  b.children = [{ ...newText(), text: 'Second writing' }];
  root.children = [a, b];
  const site = await open(page, [root]);
  const frame = page.frameLocator('iframe'),
    node = (id: string) => frame.locator('.canvas-module[data-canvas-component="' + id + '"]');
  try {
    // Page scope reaches outermost objects; an edge drop inserts beside the whole root.
    const outside = { ...newText(), text: 'Outside the outer group' };
    await objectDrop(node(root.id), site.id, outside, 'after');
    await expect(page.locator('.canvas-save-state')).toHaveText('All changes saved');
    await expect.poll(async () => (await saved(page, site)).pages[0].blocks.length).toBe(2);
    await page
      .getByRole('navigation', { name: 'Insertion scope' })
      .getByRole('button', { name: 'Page', exact: true })
      .click();
    await node(root.id).click();
    // Entering root allows a direct press-and-drag on the first group's text to move the group.
    const start = (await node(a.children[0].id).boundingBox())!,
      end = (await node(b.id).boundingBox())!;
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
    await page.mouse.down();
    await page.mouse.move(end.x + end.width / 2, end.y + end.height - 2, { steps: 14 });
    await page.mouse.up();
    await expect
      .poll(async () =>
        (await saved(page, site)).pages[0].blocks
          .find((x) => x.id === root.id)!
          .children.map((x) => x.id),
      )
      .toEqual([b.id, a.id]);
    expect(
      (await saved(page, site)).pages[0].blocks.find((x) => x.id === root.id)!.children[1]
        .children[0].text,
    ).toBe('First writing');
    // The other group is selectable from here too: move it without a separate selection click.
    const siblingStart = (await node(b.children[0].id).boundingBox())!,
      siblingEnd = (await node(a.id).boundingBox())!;
    await page.mouse.move(
      siblingStart.x + siblingStart.width / 2,
      siblingStart.y + siblingStart.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      siblingEnd.x + siblingEnd.width / 2,
      siblingEnd.y + siblingEnd.height - 2,
      { steps: 14 },
    );
    await page.mouse.up();
    await expect
      .poll(async () =>
        (await saved(page, site)).pages[0].blocks
          .find((x) => x.id === root.id)!
          .children.map((x) => x.id),
      )
      .toEqual([a.id, b.id]);
    await page.keyboard.press('ControlOrMeta+z');
    await expect
      .poll(async () =>
        (await saved(page, site)).pages[0].blocks
          .find((x) => x.id === root.id)!
          .children.map((x) => x.id),
      )
      .toEqual([b.id, a.id]);
    await page.keyboard.press('ControlOrMeta+z');
    await expect
      .poll(async () =>
        (await saved(page, site)).pages[0].blocks
          .find((x) => x.id === root.id)!
          .children.map((x) => x.id),
      )
      .toEqual([a.id, b.id]);
    await page
      .getByRole('navigation', { name: 'Insertion scope' })
      .getByRole('button', { name: 'Page', exact: true })
      .click();
    await node(root.id).click();
    await node(a.id).click();
    const inside = { ...newText(), text: 'Inside first group' };
    await objectDrop(node(a.children[0].id), site.id, inside, 'after');
    await expect
      .poll(
        async () =>
          (await saved(page, site)).pages[0].blocks.find((x) => x.id === root.id)!.children[0]
            .children.length,
      )
      .toBe(2);
  } finally {
    await close(page, site);
  }
});
test('boxes infer media and writing, page drags link existing content, and dock toggles preserve canvas geometry', async ({
  page,
}) => {
  test.setTimeout(90000);
  const box = newMagicBox();
  const site = await open(page, [box]);
  const frame = page.frameLocator('iframe'),
    node = () => frame.locator('.canvas-module[data-canvas-component="' + box.id + '"]');
  let releaseSave = () => {};
  let held = false;
  const gate = new Promise<void>((resolve) => {
    releaseSave = resolve;
  });
  await page.route('**/api/admin/sites/' + site.id, async (route) => {
    if (route.request().method() === 'PUT' && !held) {
      held = true;
      const response = await route.fetch();
      await gate;
      await route.fulfill({ response });
    } else await route.continue();
  });
  try {
    const before = (await page.locator('.browser-frame').boundingBox())!;
    await page.locator('.canvas-view-menu > summary').click();
    await page.getByRole('button', { name: 'Properties', exact: true }).click();
    await expect(page.locator('.design-inspector')).toBeVisible();
    await expect(page.locator('.design-inspector')).toHaveAttribute('data-focused', 'false');
    const after = (await page.locator('.browser-frame').boundingBox())!;
    expect(Math.abs(before.width - after.width)).toBeLessThan(1);
    expect(Math.abs(before.x - after.x)).toBeLessThan(1);
    await page.getByRole('button', { name: 'Properties', exact: true }).click();
    await expect(page.locator('.design-inspector')).toBeVisible();
    await page.locator('.canvas-view-menu > summary').click();
    const plus = (await page
        .getByRole('button', { name: 'Add objects', exact: true })
        .boundingBox())!,
      viewport = (await page.locator('.design-viewport').boundingBox())!,
      dock = (await page.locator('.design-inspector').boundingBox())!;
    expect(dock.y).toBeGreaterThanOrEqual(viewport.y - 1);
    expect(plus.y).toBeLessThan(viewport.y);
    await expect(page.getByRole('button', { name: 'Add a box', exact: true })).toBeVisible();
    await node().click({ position: { x: 3, y: 3 } });
    await expect(frame.getByRole('textbox', { name: 'Write in this box' })).toBeVisible();
    const png = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = c.height = 4;
      c.getContext('2d')!.fillRect(0, 0, 4, 4);
      return c.toDataURL().split(',')[1];
    });
    await node().evaluate((el, png) => {
      const w = el.ownerDocument.defaultView!,
        r = el.getBoundingClientRect(),
        data = new w.DataTransfer();
      data.items.add(
        new w.File([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], 'memory.png', {
          type: 'image/png',
        }),
      );
      el.dispatchEvent(
        new w.DragEvent('drop', {
          bubbles: true,
          cancelable: true,
          dataTransfer: data,
          clientX: r.left + r.width / 2,
          clientY: r.top + r.height / 2,
        }),
      );
    }, png);
    await expect
      .poll(async () => (await saved(page, site)).pages[0].blocks[0].children[0]?.kind)
      .toBe('image');
    await expect(node().locator('img')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Content & behavior', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    const caption = frame.getByRole('textbox', { name: 'Add text to this object' });
    await page.locator('.design-workbench').focus();
    await page.keyboard.type('T');
    await caption.fill('Transient writing');
    await caption.fill('');
    await expect(caption).toHaveFieldValue('');
    await caption.fill('A caption');
    await caption.fill('A caption beside my memory');
    await expect(caption).toHaveFieldValue('A caption beside my memory');
    releaseSave();
    await expect(
      frame.getByRole('textbox', { name: 'Edit text directly', exact: true }),
    ).toHaveFieldValue('A caption beside my memory');
    await frame
      .getByRole('textbox', { name: 'Edit text directly', exact: true })
      .press('ControlOrMeta+Enter');
    await expect
      .poll(async () => (await saved(page, site)).pages[0].blocks[0].children.length)
      .toBe(2);
    const current = (await saved(page, site)).pages[0].blocks[0];
    expect(current.kind).toBe('layout');
    expect(current.children[0]?.kind).toBe('image');
    await page
      .getByRole('navigation', { name: 'Insertion scope' })
      .getByRole('button', { name: 'Page', exact: true })
      .click();
    await node().click();
    await page.locator('.canvas-page-links summary').click();
    const pageLink = page.locator('.canvas-page-links button').filter({ hasText: 'Notes' });
    const source = (await pageLink.boundingBox())!;
    const destination = (await frame
      .locator('.canvas-module[data-canvas-component="' + current.children[0].id + '"] img')
      .boundingBox())!;
    await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      destination.x + destination.width / 2,
      destination.y + destination.height / 2,
      { steps: 12 },
    );
    await page.mouse.move(
      destination.x + destination.width / 2 + 1,
      destination.y + destination.height / 2,
    );
    await page.mouse.up();
    await expect
      .poll(
        async () => (await saved(page, site)).pages[0].blocks[0].children[0].settings.linkPageId,
      )
      .toBe('notes');
    const extra = newMagicBox();
    await page
      .getByRole('navigation', { name: 'Insertion scope' })
      .getByRole('button', { name: 'Page', exact: true })
      .click();
    await node().click();
    await objectDrop(
      frame.locator('.canvas-module[data-canvas-component="' + current.children[1].id + '"]'),
      site.id,
      extra,
      'after',
    );
    await expect(
      frame.locator('.canvas-module[data-canvas-component="' + extra.id + '"]'),
    ).toBeVisible();
    await expect(frame.getByRole('textbox', { name: 'Write in this box' })).toBeVisible();
    await objectDrop(
      frame.locator('.canvas-module[data-canvas-component="' + extra.id + '"]'),
      site.id,
      pageView(site.pages[1]),
    );
    await expect
      .poll(
        async () =>
          (await saved(page, site)).pages[0].blocks[0].children.find((b) => b.id === extra.id)
            ?.children[0]?.kind,
      )
      .toBe('page-embed');
    await expect(
      page.getByRole('button', { name: 'Content & behavior', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(
      page
        .locator('.design-inspector')
        .getByRole('combobox', { name: 'Embedded presentation', exact: true }),
    ).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('scoped-boxes.png') });
  } finally {
    releaseSave();
    await page.unrouteAll({ behavior: 'wait' });
    await close(page, site);
  }
});

test('typing into an empty box preserves the caret and further boxes compose with its writing', async ({
  page,
}) => {
  test.setTimeout(90000);
  const box = newMagicBox(),
    site = await open(page, [box]),
    frame = page.frameLocator('iframe');
  try {
    await frame.locator('.canvas-module[data-canvas-component="' + box.id + '"]').click();
    await frame.getByRole('textbox', { name: 'Write in this box' }).fill('A note starts here');
    const writing = frame.getByRole('textbox', { name: 'Edit text directly', exact: true });
    await expect(writing).toBeFocused();
    await expect(writing).toHaveFieldValue('A note starts here');
    await writing.press('ControlOrMeta+Enter');
    await expect
      .poll(async () => (await saved(page, site)).pages[0].blocks[0].children[0]?.kind)
      .toBe('markdown');
    await page
      .getByRole('navigation', { name: 'Insertion scope' })
      .getByRole('button', { name: 'Text', exact: true })
      .click();
    const nested = newMagicBox();
    await objectDrop(
      frame.locator('.canvas-module[data-canvas-component="' + box.id + '"]'),
      site.id,
      nested,
    );
    await expect
      .poll(async () => (await saved(page, site)).pages[0].blocks[0].children.length)
      .toBe(2);
    const group = (await saved(page, site)).pages[0].blocks[0];
    expect(group.kind).toBe('layout');
    expect(group.children[1].text).toBe('A note starts here');
    expect(group.children[0].id).toBe(nested.id);
    await expect(frame.getByLabel('Add media to this box', { exact: true })).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('box-ready.png') });
  } finally {
    await close(page, site);
  }
});

test('touch holds move only the selectable group and quick swipes do not move objects', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'This check injects touch through Chromium CDP.');
  test.setTimeout(90000);
  const root = newSection(),
    a = newSection(),
    b = newSection();
  a.children = [{ ...newText(), text: 'First touch group' }];
  b.children = [{ ...newText(), text: 'Second touch group' }];
  root.children = [a, b];
  const site = await open(page, [root]),
    frame = page.frameLocator('iframe');
  const touch = await page.context().newCDPSession(page);
  try {
    await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    await frame.locator('.canvas-module[data-canvas-component="' + root.id + '"]').click();
    const start = (await frame
        .locator('.canvas-module[data-canvas-component="' + a.children[0].id + '"]')
        .boundingBox())!,
      end = (await frame
        .locator('.canvas-module[data-canvas-component="' + b.id + '"]')
        .boundingBox())!;
    const from = { x: start.x + start.width / 2, y: start.y + start.height / 2 },
      to = { x: end.x + end.width / 2, y: end.y + end.height - 2 };
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    await page.waitForTimeout(350);
    for (let i = 1; i <= 8; i++)
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [
          { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 },
        ],
      });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect
      .poll(async () => (await saved(page, site)).pages[0].blocks[0].children.map((c) => c.id))
      .toEqual([b.id, a.id]);
    await page
      .getByRole('navigation', { name: 'Insertion scope' })
      .getByRole('button', { name: 'Page', exact: true })
      .click();
    await frame.locator('.canvas-module[data-canvas-component="' + root.id + '"]').click();
    const box = (await frame
      .locator('.canvas-module[data-canvas-component="' + b.id + '"]')
      .boundingBox())!;
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: box.x + 40, y: box.y + 40 }],
    });
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: box.x + 40, y: box.y + 70 }],
    });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(frame.locator('.canvas-move-ghost')).toHaveCount(0);
    expect((await saved(page, site)).pages[0].blocks[0].children.map((c) => c.id)).toEqual([
      b.id,
      a.id,
    ]);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await expect(page.getByRole('button', { name: 'Add objects', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Return to canvas', exact: true }).click();
    const plus = page.getByRole('button', { name: 'Add objects', exact: true });
    await expect(plus).toBeVisible();
    const plusBounds = (await plus.boundingBox())!,
      canvasBounds = (await page.locator('.design-viewport').boundingBox())!;
    expect(plusBounds.y).toBeLessThan(canvasBounds.y);
    await page.screenshot({ path: test.info().outputPath('scope-mobile.png') });
  } finally {
    await touch.detach();
    await close(page, site);
  }
});

test('the persistent Box tool accepts typing immediately in Layout and media preserves that writing', async ({
  page,
}) => {
  test.setTimeout(90000);
  const site = await open(page, [], 'design'),
    frame = page.frameLocator('iframe');
  try {
    const source = (await page
      .getByRole('button', { name: 'Add a box', exact: true })
      .boundingBox())!;
    const destination = (await frame
      .locator('[data-puck-dropzone="root:default-zone"]')
      .boundingBox())!;
    expect(source.height).toBeLessThanOrEqual(36);
    expect(
      (await page.getByRole('button', { name: 'Add objects', exact: true }).boundingBox())!.height,
    ).toBeLessThanOrEqual(36);
    await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      destination.x + destination.width / 2,
      destination.y + destination.height / 2,
      { steps: 12 },
    );
    await page.mouse.move(
      destination.x + destination.width / 2 + 1,
      destination.y + destination.height / 2,
    );
    await page.mouse.up();
    await expect(frame.getByRole('textbox', { name: 'Write in this box' })).toBeFocused();
    await expect(page.locator('.editor-mode-design')).toBeVisible();
    await expect(frame.locator('.selection-drag-border')).toHaveCount(0);
    await page.keyboard.type('A note without another click');
    await expect(
      frame.getByRole('textbox', { name: 'Edit text directly', exact: true }),
    ).toHaveFieldValue('A note without another click');
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    await expect
      .poll(async () => (await saved(page, site)).pages[0].blocks[0]?.children[0]?.text)
      .toBe('A note without another click');
    const textId = (await saved(page, site)).pages[0].blocks[0].children[0].id;
    await page.getByRole('button', { name: 'Layout', exact: true }).click();
    await expect(page.locator('.editor-mode-design')).toBeVisible();
    const png = Buffer.from(
      await page.evaluate(() => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 4;
        canvas.getContext('2d')!.fillRect(0, 0, 4, 4);
        return canvas.toDataURL().split(',')[1];
      }),
      'base64',
    );
    await frame.locator('.canvas-module[data-canvas-component="' + textId + '"]').evaluate(
      (el, bytes) => {
        const w = el.ownerDocument.defaultView!,
          data = new w.DataTransfer(),
          r = el.getBoundingClientRect();
        data.items.add(new w.File([new Uint8Array(bytes)], 'memory.png', { type: 'image/png' }));
        el.dispatchEvent(
          new w.DragEvent('drop', {
            bubbles: true,
            cancelable: true,
            dataTransfer: data,
            clientX: r.left + r.width / 2,
            clientY: r.top + r.height / 2,
          }),
        );
      },
      [...png],
    );
    await expect
      .poll(async () => (await saved(page, site)).pages[0].blocks[0].children.map((b) => b.kind))
      .toEqual(['image', 'markdown']);
    expect((await saved(page, site)).pages[0].blocks[0].children[1].text).toBe(
      'A note without another click',
    );
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add a box', exact: true })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Layout', exact: true }).click();
    await page
      .getByRole('navigation', { name: 'Insertion scope' })
      .getByRole('button', { name: 'Page', exact: true })
      .click();
    await page.getByRole('button', { name: 'Add a box', exact: true }).click();
    await expect(frame.getByRole('textbox', { name: 'Write in this box' })).toBeFocused();
    await page.keyboard.type('Mobile writing');
    await expect(
      frame.getByRole('textbox', { name: 'Edit text directly', exact: true }),
    ).toHaveFieldValue('Mobile writing');
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    await expect(
      page.getByRole('complementary', { name: 'Design inspector', exact: true }),
    ).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('mobile-box-writing.png') });
  } finally {
    await close(page, site);
  }
});

test('provisional insertion permits both siblings and children and clear outside drops escape an explicit scope', async ({
  page,
}) => {
  test.setTimeout(90000);
  const root = newSection(),
    other = newSection();
  root.title = 'Original scope';
  other.title = 'Other scope';
  other.children = [{ ...newText(), text: 'Other writing' }];
  const site = await open(page, [root, other], 'design'),
    frame = page.frameLocator('iframe');
  const node = (id: string) => frame.locator('.canvas-module[data-canvas-component="' + id + '"]');
  try {
    await node(root.id).click();
    await page.getByRole('button', { name: 'Add a box', exact: true }).click();
    await expect
      .poll(async () => (await saved(page, site)).pages[0].blocks[0].children.length)
      .toBe(1);
    const first = (await saved(page, site)).pages[0].blocks[0].children[0];
    await expect(node(first.id)).toHaveAttribute('data-provisional-object', 'true');
    const second = newMagicBox();
    await objectDrop(node(root.id), site.id, second, 'after');
    await expect
      .poll(async () => (await saved(page, site)).pages[0].blocks[0].children.length)
      .toBe(2);
    expect((await saved(page, site)).pages[0].blocks[0].children[0].children).toHaveLength(0);
    const child = newMagicBox();
    await objectDrop(node(second.id), site.id, child);
    await expect
      .poll(async () => (await saved(page, site)).pages[0].blocks[0].children[1].children.length)
      .toBe(1);
    await page
      .getByRole('navigation', { name: 'Insertion scope' })
      .getByRole('button', { name: 'Page', exact: true })
      .click();
    await node(root.id).click();
    const outside = newMagicBox();
    await objectDrop(node(other.id), site.id, outside, 'after');
    await expect.poll(async () => (await saved(page, site)).pages[0].blocks.length).toBe(3);
    expect(
      (await saved(page, site)).pages[0].blocks.find((b) => b.id === other.id)!.children,
    ).toHaveLength(1);
    await page.getByRole('button', { name: 'Add objects', exact: true }).click();
    const dock = page.getByRole('group', { name: 'Choose an object to insert' });
    await expect(
      dock.getByRole('heading', { name: 'Browse components', exact: true }),
    ).toBeVisible();
    await expect(dock.getByRole('button', { name: 'Add Image', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add a box', exact: true })).toBeVisible();
  } finally {
    await close(page, site);
  }
});

test('empty boxes delete through their focused writer; filled text keeps native character deletion', async ({
  page,
}) => {
  const site = await open(page, [], 'design'),
    frame = page.frameLocator('iframe');
  try {
    for (const key of ['Backspace', 'Delete']) {
      await page.getByRole('button', { name: 'Add a box', exact: true }).click();
      await expect(frame.getByRole('textbox', { name: 'Write in this box' })).toBeFocused();
      await page.keyboard.press(key);
      await expect.poll(async () => (await saved(page, site)).pages[0].blocks.length).toBe(0);
    }
    await page.getByRole('button', { name: 'Add a box', exact: true }).click();
    await expect(frame.getByRole('textbox', { name: 'Write in this box' })).toBeFocused();
    await page.keyboard.type('AB');
    await page.keyboard.press('Backspace');
    await expect(
      frame.getByRole('textbox', { name: 'Edit text directly', exact: true }),
    ).toHaveFieldValue('A');
    await expect
      .poll(async () => (await saved(page, site)).pages[0].blocks[0]?.children[0]?.text)
      .toBe('A');
  } finally {
    await close(page, site);
  }
});

test('image selection reserves no writing space; crop and rotation are available and typing creates a caption only then', async ({
  page,
}) => {
  test.setTimeout(90000);
  const box = newMagicBox(),
    site = await open(page, [box]),
    frame = page.frameLocator('iframe');
  const node = () => frame.locator('.canvas-module[data-canvas-component="' + box.id + '"]');
  try {
    await node().click();
    const png = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 12;
      c.height = 8;
      const g = c.getContext('2d')!;
      g.fillStyle = 'red';
      g.fillRect(0, 0, 6, 8);
      g.fillStyle = 'blue';
      g.fillRect(6, 0, 6, 8);
      return c.toDataURL().split(',')[1];
    });
    await frame.getByLabel('Add media to this box', { exact: true }).setInputFiles({
      name: 'landscape.png',
      mimeType: 'image/png',
      buffer: Buffer.from(png, 'base64'),
    });
    await expect(node().locator('img')).toBeVisible();
    await expect(node().locator('[data-box-writing-anchor],figcaption')).toHaveCount(0);
    const height = (await node().boundingBox())!.height;
    await expect
      .poll(async () => (await saved(page, site)).pages[0].blocks[0].children[0]?.imageUrl)
      .toMatch(/^\/api\/media\//);
    const initialUrl = (await saved(page, site)).pages[0].blocks[0].children[0].imageUrl;
    const crop = page
      .getByRole('toolbar', { name: 'Insert and format objects' })
      .getByRole('button', { name: 'Crop or rotate image', exact: true });
    await expect(crop).toBeVisible();
    await crop.click();
    const dialog = page.getByRole('dialog', { name: 'Crop artwork' });
    await dialog.getByRole('button', { name: 'Rotate image right', exact: true }).click();
    await expect(dialog.getByLabel('Image rotation angle')).toHaveText('90°');
    await expect
      .poll(() =>
        dialog.getByLabel('Crop preview').evaluate((c: HTMLCanvasElement) => c.height > c.width),
      )
      .toBe(true);
    const dimensions = await dialog
      .getByLabel('Crop preview')
      .evaluate((c: HTMLCanvasElement) => ({ width: c.width, height: c.height }));
    expect(dimensions.height).toBeGreaterThan(dimensions.width);
    const pixels = await dialog.getByLabel('Crop preview').evaluate((c: HTMLCanvasElement) => {
      const g = c.getContext('2d')!;
      return [
        Array.from(g.getImageData(c.width / 2, 1, 1, 1).data),
        Array.from(g.getImageData(c.width / 2, c.height - 2, 1, 1).data),
      ];
    });
    expect(pixels[0][0]).toBeGreaterThan(200);
    expect(pixels[0][2]).toBeLessThan(25);
    expect(pixels[1][2]).toBeGreaterThan(200);
    expect(pixels[1][0]).toBeLessThan(25);
    await dialog.getByRole('combobox', { name: 'Image format' }).selectOption('square');
    await dialog.getByRole('button', { name: 'Use cropped image', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect
      .poll(async () => (await saved(page, site)).pages[0].blocks[0].children[0]?.imageUrl)
      .not.toBe(initialUrl);
    await expect(node().locator('[data-box-writing-anchor],figcaption')).toHaveCount(0);
    expect((await node().boundingBox())!.height).toBeGreaterThan(height);
    await page.locator('.design-workbench').focus();
    await page.keyboard.type('A caption, created when I write.');
    await expect(
      frame.getByRole('textbox', { name: 'Edit text directly', exact: true }),
    ).toHaveFieldValue('A caption, created when I write.');
    await expect(
      frame.getByRole('textbox', { name: 'Edit text directly', exact: true }),
    ).toBeFocused();
    await expect
      .poll(async () => (await saved(page, site)).pages[0].blocks[0].children.map((b) => b.kind))
      .toEqual(['image', 'markdown']);
    expect((await saved(page, site)).pages[0].blocks[0].settings.textFlow).toBeUndefined();
  } finally {
    await close(page, site);
  }
});

test('the enclosing scope can drop boxes into text and quick wrapping choices match the public preview', async ({
  page,
}) => {
  test.setTimeout(90000);
  const text = {
    ...newText(),
    text: Array(60)
      .fill('A memory can hold a picture and keep its words flowing around it.')
      .join(' '),
  };
  const parent = newSection();
  parent.children = [text];
  const site = await open(page, [parent]),
    frame = page.frameLocator('iframe');
  const node = (id: string) => frame.locator('.canvas-module[data-canvas-component="' + id + '"]');
  try {
    await node(parent.id).click({ position: { x: 3, y: 3 } });
    const source = (await page
      .getByRole('button', { name: 'Add a box', exact: true })
      .boundingBox())!;
    const destination = (await node(text.id).boundingBox())!;
    await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
    await page.mouse.down();
    await page.mouse.move(destination.x + destination.width / 2, destination.y + 80, { steps: 20 });
    await page.mouse.move(destination.x + destination.width / 2 + 1, destination.y + 81);
    await page.mouse.up();
    await expect
      .poll(async () => (await saved(page, site)).pages[0].blocks[0].children[0].settings.textFlow)
      .toBe(true);
    const inset = (await saved(page, site)).pages[0].blocks[0].children[0].children[0];
    await expect(page.getByRole('group', { name: 'Text wrapping', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Object left, text around', exact: true }).click();
    await expect
      .poll(
        async () =>
          (await saved(page, site)).pages[0].blocks[0].children[0].children[0].settings.textWrap,
      )
      .toBe('left');
    const cssFloat = () =>
      node(inset.id).evaluate(
        (el) =>
          getComputedStyle(
            el.parentElement!.closest('.text-flow-frame')!.querySelector('.text-flow-exclusion')!,
          ).float,
      );
    await expect.poll(cssFloat).toBe('left');
    const insetBounds = (await node(inset.id).boundingBox())!,
      hostBounds = (await node(parent.id).boundingBox())!;
    expect(insetBounds.width).toBeLessThan(hostBounds.width * 0.65);
    await page.getByRole('button', { name: 'Object right, text around', exact: true }).click();
    await expect.poll(cssFloat).toBe('right');
    const wrapProperty = page.getByRole('combobox', { name: 'Text wrapping', exact: true });
    await wrapProperty.selectOption('above');
    await expect(node(inset.id).locator('..')).not.toHaveAttribute('data-flow-inset');
    await wrapProperty.selectOption('right');
    await expect.poll(cssFloat).toBe('right');
    await page.locator('.design-workbench').focus();
    await page.keyboard.type('An inset memory');
    const insetWriting = frame.getByRole('textbox', { name: 'Edit text directly', exact: true });
    await expect(insetWriting).toHaveFieldValue('An inset memory');
    await insetWriting.press('ControlOrMeta+Enter');
    await expect(page.locator('.canvas-save-state')).toHaveText('All changes saved');
    await page
      .getByRole('navigation', { name: 'Insertion scope' })
      .getByRole('button', { name: 'Box', exact: true })
      .click();
    const widthBefore = (await node(inset.id).boundingBox())!.width;
    const handle = node(inset.id)
      .locator(':scope > .object-resize-controls')
      .getByRole('button', { name: 'Resize right', exact: true });
    const handleBounds = (await handle.boundingBox())!;
    await handle.hover();
    await page.mouse.down();
    await page.mouse.move(
      handleBounds.x + handleBounds.width / 2 + 45,
      handleBounds.y + handleBounds.height / 2,
      { steps: 12 },
    );
    await page.mouse.up();
    await expect
      .poll(async () => (await node(inset.id).boundingBox())!.width)
      .toBeGreaterThan(widthBefore + 25);
    await expect(node(inset.id).locator(':scope > .selection-drag-border')).toBeVisible();
    await expect
      .poll(
        async () =>
          (await saved(page, site)).pages[0].blocks[0].children[0].children[0].settings.textWrap,
      )
      .toBe('right');
    await page.screenshot({ path: test.info().outputPath('text-wrapping.png') });
    const preview = await page.context().newPage();
    try {
      await preview.goto('/studio/sites/' + site.id + '/preview/');
      await expect
        .poll(() =>
          preview
            .locator('[data-section-id="' + inset.id + '"]')
            .evaluate(
              (el) =>
                getComputedStyle(
                  el.closest('.text-flow-frame')!.querySelector('.text-flow-exclusion')!,
                ).float,
            ),
        )
        .toBe('right');
      await expect(preview.locator('[data-section-id="' + inset.id + '"]')).toContainText(
        'An inset memory',
      );
      await expect(preview.locator('[data-section-id="' + text.id + '"]')).toContainText(
        'A memory can hold a picture',
      );
      await preview.setViewportSize({ width: 390, height: 844 });
      expect(
        await preview.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      ).toBe(true);
    } finally {
      await preview.close();
    }
  } finally {
    await close(page, site);
  }
});

test('an empty page accepts a box in open canvas space and both focused docks retain stable geometry', async ({
  page,
}) => {
  const site = await open(page, [], 'design');
  try {
    const frame = page.frameLocator('iframe');
    const source = page.getByRole('button', { name: 'Add a box', exact: true });
    const canvas = frame.locator('.canvas-page');
    const r = (await canvas.boundingBox())!;
    const vp = (await page.locator('.design-viewport').boundingBox())!;
    const p = {
      x: Math.min(r.x + r.width - 35, vp.x + vp.width - 35),
      y: Math.min(r.y + 360, vp.y + vp.height - 35),
    };
    const start = (await source.boundingBox())!;
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
    await page.mouse.down();
    await page.mouse.move(p.x, p.y, { steps: 16 });
    await page.mouse.up();
    await expect(frame.locator('.canvas-module')).toHaveCount(1);
    await expect(frame.getByRole('textbox', { name: 'Write in this box' })).toBeFocused();
    await page.keyboard.type('A box dropped into open space');
    await expect
      .poll(async () => (await saved(page, site)).pages[0].blocks[0]?.children[0]?.text)
      .toBe('A box dropped into open space');
    const before = (await page.locator('.browser-frame').boundingBox())!;
    const left = page.locator('.design-library'),
      right = page.locator('.design-inspector');
    await expect(left).toBeVisible();
    await expect(right).toBeVisible();
    await left.hover();
    await expect(left).toHaveAttribute('data-focused', 'true');
    await expect(right).toHaveAttribute('data-focused', 'false');
    await right.hover();
    await expect(right).toHaveAttribute('data-focused', 'true');
    await expect(left).toHaveAttribute('data-focused', 'false');
    const after = (await page.locator('.browser-frame').boundingBox())!;
    expect(after.x).toBeCloseTo(before.x, 0);
    expect(after.width).toBeCloseTo(before.width, 0);
    await expect(page.locator('.object-move-grip')).toHaveCount(0);
    const toolbar = (await page.locator('.editor-command-bar').boundingBox())!;
    expect(toolbar.height).toBeLessThan(100);
    await page.screenshot({ path: test.info().outputPath('persistent-editor.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(left).toBeVisible();
    await expect(right).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    const mobileCanvas = (await page.locator('.design-viewport').boundingBox())!;
    const mobileDock = (await right.boundingBox())!;
    expect(mobileCanvas.y + mobileCanvas.height).toBeLessThanOrEqual(mobileDock.y + 2);
  } finally {
    await close(page, site);
  }
});

test('ordinary linked children and preview tiles offer refresh with explicit docking', async ({
  page,
}) => {
  const menu = newSection();
  menu.children = [
    { ...newText(), text: 'First page', settings: { clickable: true, linkPageId: 'home' } },
    { ...newText(), text: 'Notebook', settings: { clickable: true, linkPageId: 'notes' } },
  ];
  // The first id is assigned by blankSite; fix it after creation via the API, then reopen.
  const site = await open(page, [menu]);
  try {
    const current = await (await page.request.get('/api/admin/sites/' + site.id)).json();
    current.draft.pages[0].blocks[0].children[0].settings.linkPageId = current.draft.pages[0].id;
    current.draft.pages.push({
      ...structuredClone(current.draft.pages[1]),
      id: 'art',
      path: '/art',
      title: 'Art',
    });
    expect(
      (
        await page.request.put('/api/admin/sites/' + site.id, {
          headers,
          data: { definition: current.draft, revision: current.revision },
        })
      ).ok(),
    ).toBe(true);
    await page.reload();
    const frame = page.frameLocator('iframe');
    const group = frame.locator('.canvas-module[data-canvas-component="' + menu.id + '"]');
    await expect(group).toBeVisible();
    await group.click({ position: { x: 4, y: 4 } });
    await expect(
      page.getByRole('button', { name: 'Refresh page links', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Refresh page links', exact: true }).click();
    await expect
      .poll(async () => (await saved(page, site)).pages[0].blocks[0].children.length)
      .toBe(3);
    await expect(group.getByText('Art', { exact: true })).toBeVisible();
    await group.getByRole('button', { name: 'Edit text directly', exact: true }).first().click();
    const writing = frame.getByRole('textbox', { name: 'Edit text directly', exact: true });
    await expect(writing).toBeFocused();
    await writing.fill('Start here');
    await writing.press('ControlOrMeta+Enter');
    await expect
      .poll(async () => (await saved(page, site)).pages[0].blocks[0].children[0].text)
      .toBe('Start here');
    await page
      .getByRole('navigation', { name: 'Insertion scope' })
      .getByRole('button', { name: 'Section', exact: true })
      .click();
    await page
      .getByRole('combobox', { name: 'Page link placement', exact: true })
      .selectOption('top');
    await expect(frame.locator('.surface-top .editable-page-group')).toBeVisible();
    expect(
      await frame
        .locator('.surface-top .editable-page-group')
        .evaluate((el) => el.getBoundingClientRect().height),
    ).toBeLessThan(96);
    await page.screenshot({ path: test.info().outputPath('editable-page-links.png') });
    await page
      .locator('.design-inspector')
      .getByRole('combobox', { name: 'Page group items', exact: true })
      .selectOption('previews');
    await page.getByRole('button', { name: 'Refresh from pages', exact: true }).click();
    await expect
      .poll(async () =>
        (await saved(page, site)).pages[0].blocks[0].children.every((b) => b.kind === 'page-embed'),
      )
      .toBe(true);
    await expect(
      frame.locator('.surface-content .canvas-module[data-canvas-component="' + menu.id + '"]'),
    ).toBeVisible();
    await expect(frame.locator('.surface-content .editable-page-group')).toHaveCount(0);
    await expect(
      page.getByRole('combobox', { name: 'Page link placement', exact: true }),
    ).toHaveCount(1);
    await page.goto('/studio/sites/' + site.id + '/preview');
    await expect(page.getByRole('button', { name: 'Refresh from pages', exact: true })).toHaveCount(
      0,
    );
  } finally {
    await close(page, site);
  }
});
