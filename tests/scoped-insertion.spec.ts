import { test, expect, type Page, type Locator } from '@playwright/test';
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
    // With no entered group even a deep drop remains outside the root.
    const outside = { ...newText(), text: 'Outside the outer group' };
    await objectDrop(node(a.children[0].id), site.id, outside);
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
    await page.getByRole('button', { name: 'Properties', exact: true }).click();
    await expect(page.locator('.design-inspector')).toHaveCount(0);
    const after = (await page.locator('.browser-frame').boundingBox())!;
    expect(Math.abs(before.width - after.width)).toBeLessThan(1);
    expect(Math.abs(before.x - after.x)).toBeLessThan(1);
    await page.getByRole('button', { name: 'Properties', exact: true }).click();
    await expect(page.locator('.design-inspector')).toBeVisible();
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
    await expect.poll(async () => (await saved(page, site)).pages[0].blocks[0].kind).toBe('image');
    await expect(node().locator('img')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Content & behavior', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    const caption = frame.getByRole('textbox', { name: 'Add text to this object' });
    await caption.fill('Transient writing');
    await caption.fill('');
    await expect(caption).toHaveValue('');
    await caption.fill('A caption');
    await caption.fill('A caption beside my memory');
    await expect(caption).toHaveValue('A caption beside my memory');
    releaseSave();
    await expect(
      frame.getByRole('textbox', { name: 'Edit text directly', exact: true }),
    ).toHaveValue('A caption beside my memory');
    await frame
      .getByRole('textbox', { name: 'Edit text directly', exact: true })
      .press('ControlOrMeta+Enter');
    await expect
      .poll(async () => (await saved(page, site)).pages[0].blocks[0].children.length)
      .toBe(2);
    const current = (await saved(page, site)).pages[0].blocks[0];
    expect(current.kind).toBe('layout');
    expect(current.children[0].kind).toBe('image');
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
            ?.kind,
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
    await page.unroute('**/api/admin/sites/' + site.id);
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
    await expect(writing).toHaveValue('A note starts here');
    await writing.press('ControlOrMeta+Enter');
    await expect
      .poll(async () => (await saved(page, site)).pages[0].blocks[0].kind)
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
    expect(group.children[0].text).toBe('A note starts here');
    expect(group.children[1].id).toBe(nested.id);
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
    ).toHaveValue('A note without another click');
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    await expect
      .poll(async () => (await saved(page, site)).pages[0].blocks[0]?.text)
      .toBe('A note without another click');
    const textId = (await saved(page, site)).pages[0].blocks[0].id;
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
      .toEqual(['markdown', 'image']);
    expect((await saved(page, site)).pages[0].blocks[0].children[0].text).toBe(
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
    ).toHaveValue('Mobile writing');
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    await expect(
      page.getByRole('complementary', { name: 'Design inspector', exact: true }),
    ).not.toBeVisible();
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
