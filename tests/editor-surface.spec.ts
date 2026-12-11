import {
  closePageEditor,
  openPageCanvas,
  rememberContentView,
  saveContentAndReview,
  saveLayoutAndContinue,
} from './support/editor';
import { test, expect, type Page } from '@playwright/test';
import { ownerKey } from './support/config';
import { blankSite, newBlock, type SiteDefinition } from '../lib/site-builder';
import { duplicatePage } from '../lib/page-formats';
import { captureSnippet, linkedInstance, walkBlocks } from '../lib/site-library';
const origin = 'http://127.0.0.1:3000';
async function make(page: Page, prepare?: (site: SiteDefinition) => void) {
  page.setDefaultTimeout(12000);
  await rememberContentView(page);
  expect(
    (
      await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } })
    ).ok(),
  ).toBe(true);
  const site = blankSite('surface-' + crypto.randomUUID().slice(0, 8), 'Surface tests');
  site.pages[0].blocks = [
    { ...newBlock('hero'), title: 'Editable heading', text: 'An introduction.' },
    ...Array.from({ length: 8 }, (_, i) => ({
      ...newBlock('markdown'),
      title: 'Section ' + i,
      text: Array(10).fill('Some longer writing to scroll through.').join('\n\n'),
    })),
  ];
  site.pages.push({
    ...structuredClone(site.pages[0]),
    id: 'notes',
    path: '/notes',
    title: 'Notes',
    blocks: [{ ...newBlock('hero'), title: 'Notes heading', text: 'Notes writing.' }],
  });
  prepare?.(site);
  expect(
    (await page.request.post('/api/admin/sites', { headers: { origin }, data: site })).ok(),
  ).toBe(true);
  return site;
}
async function cleanup(page: Page, site: SiteDefinition) {
  const saved = await page.request.get('/api/admin/sites/' + site.id);
  if (saved.ok())
    await page.request.delete(
      `/api/admin/sites/${site.id}?revision=${(await saved.json()).revision}`,
      { headers: { origin } },
    );
}
async function open(page: Page, site: SiteDefinition) {
  await page.goto(`/studio/sites?site=${site.id}&tool=design`);
  await openPageCanvas(page);
  await expect(page.locator('.design-workbench')).toBeVisible();
}

test('layout and content expose one dock at a time; native media drops replace or insert at the visible target and undo safely', async ({
  page,
}) => {
  test.setTimeout(120000);
  const image = newBlock('image'),
    paragraph = {
      ...newBlock('markdown'),
      title: 'After the photograph',
      text: 'Keep this writing.',
    };
  const site = await make(page, (s) => {
    s.pages[0].blocks = [image, paragraph];
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await open(page, site);
    await expect(page.getByRole('complementary', { name: 'Component dock' })).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Design inspector' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Page content', exact: true }).click();
    let frame = page.frameLocator('iframe');
    await expect(frame.locator('[data-canvas-guidance]').first()).toBeVisible();
    await expect(frame.locator('[data-canvas-guidance] [role=button]')).toHaveCount(0);
    await frame
      .locator(`[data-canvas-component="${image.id}"]`)
      .click({ button: 'right', position: { x: 20, y: 20 } });
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Component dock' })).toHaveCount(0);
    const inspector = page.getByRole('complementary', { name: 'Design inspector' });
    await expect(inspector).toBeVisible();
    await expect(inspector.getByRole('heading', { name: 'Photograph', exact: true })).toBeVisible();
    frame = page.frameLocator('iframe');
    const picture = frame.locator(`.canvas-module[data-canvas-component="${image.id}"]`);
    const png = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 4;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#d8b09b';
      ctx.fillRect(0, 0, 4, 4);
      return canvas.toDataURL('image/png').split(',')[1];
    });
    async function drop(
      locator: ReturnType<typeof frame.locator>,
      position: 'middle' | 'after',
      name: string,
    ) {
      await locator.evaluate(
        (element, { png, position, name }) => {
          const doc = element.ownerDocument,
            win = doc.defaultView!;
          const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
          const data = new win.DataTransfer();
          data.items.add(new win.File([bytes], name, { type: 'image/png' }));
          const r = element.getBoundingClientRect();
          const point = {
            clientX: r.left + r.width / 2,
            clientY: position === 'middle' ? r.top + r.height / 2 : r.bottom - 1,
          };
          element.dispatchEvent(
            new win.DragEvent('dragover', {
              bubbles: true,
              cancelable: true,
              dataTransfer: data,
              ...point,
            }),
          );
        },
        { png, position, name },
      );
      await expect(frame.locator('.canvas-file-target')).toContainText(
        position === 'middle' ? 'Replace media' : 'Insert media here',
      );
      await locator.evaluate(
        (element, { png, position, name }) => {
          const win = element.ownerDocument.defaultView!,
            data = new win.DataTransfer();
          data.items.add(
            new win.File([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], name, {
              type: 'image/png',
            }),
          );
          const r = element.getBoundingClientRect();
          element.dispatchEvent(
            new win.DragEvent('drop', {
              bubbles: true,
              cancelable: true,
              dataTransfer: data,
              clientX: r.left + r.width / 2,
              clientY: position === 'middle' ? r.top + r.height / 2 : r.bottom - 1,
            }),
          );
        },
        { png, position, name },
      );
    }
    await drop(picture, 'middle', 'first.png');
    await expect(picture.locator('img')).toHaveAttribute('src', /\/api\/media\//);
    await expect(page.getByRole('status').filter({ hasText: 'Media replaced.' })).toBeVisible();
    await drop(
      frame.locator(`.canvas-module[data-canvas-component="${paragraph.id}"]`),
      'after',
      'second.png',
    );
    await expect(frame.locator('.canvas-module.block-image')).toHaveCount(2);
    await page.getByRole('button', { name: '↶ Undo', exact: true }).click();
    await expect(frame.locator('.canvas-module.block-image')).toHaveCount(1);
    await expect(frame.getByText('Keep this writing.', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '↷ Redo', exact: true }).click();
    await expect(frame.locator('.canvas-module.block-image')).toHaveCount(2);
    await page.getByRole('button', { name: 'Page properties', exact: true }).click();
    await expect(inspector.getByRole('textbox', { name: 'Page name', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Open layout tools', exact: true }).click();
    await expect(page.locator('.editor-mode-design')).toBeVisible();
    await expect(page.locator('.design-inspector')).toHaveCount(0);
    await page.getByRole('tab', { name: 'Presets', exact: true }).click();
    await page
      .getByRole('combobox', { name: 'Component category', exact: true })
      .selectOption('tools');
    await expect(
      page
        .locator('.dock-component')
        .filter({ has: page.getByText('Shop & enquiries', { exact: true }) })
        .getByRole('button', { name: 'Use filled template ↗', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: '↶ Undo', exact: true }).click();
    await expect(frame.locator('.canvas-module.block-image')).toHaveCount(1);
    await page.getByRole('button', { name: '↷ Redo', exact: true }).click();
    await expect(frame.locator('.canvas-module.block-image')).toHaveCount(2);
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.locator('.canvas-save-state')).toHaveText('Saved private draft');
    const saved = await (await page.request.get('/api/admin/sites/' + site.id)).json();
    expect(saved.draft.pages[0].blocks.map((b: { kind: string }) => b.kind)).toEqual([
      'image',
      'markdown',
      'image',
    ]);
    expect(saved.publishedRevision).toBeNull();
    expect(errors).toEqual([]);
  } finally {
    await cleanup(page, site);
  }
});

test('selection tracks page scrolling; tools remain visible; text edits directly with native undo and saved stages', async ({
  page,
}, info) => {
  test.setTimeout(90000);
  const site = await make(page);
  try {
    await open(page, site);
    await page.getByRole('button', { name: 'Content', exact: true }).click();
    const frame = page.frameLocator('iframe');
    const stableFrame = (await page.locator('iframe').boundingBox())!;
    const stableDock = (await page.locator('.design-inspector').boundingBox())!;
    await frame.getByRole('button', { name: 'Edit heading directly' }).first().dblclick();
    const title = frame.getByRole('textbox', { name: 'Edit heading directly' });
    await title.evaluate((element) => {
      element.dataset.caretProbe = 'same-input';
    });
    const componentCount = await frame.locator('[data-puck-component]').count();
    const titleSize = (await title.boundingBox())!;
    await title.click({ position: { x: 3, y: Math.min(20, titleSize.height / 2) } });
    const start = await title.evaluate((element: HTMLTextAreaElement) => element.selectionStart);
    await title.click({
      position: { x: titleSize.width - 3, y: Math.min(20, titleSize.height / 2) },
    });
    expect(
      await title.evaluate((element: HTMLTextAreaElement) => element.selectionStart),
    ).toBeGreaterThan(start + 5);
    await expect(title).toHaveAttribute('data-caret-probe', 'same-input');
    expect(
      Math.abs((await page.locator('iframe').boundingBox())!.width - stableFrame.width),
    ).toBeLessThan(2);
    expect(
      Math.abs((await page.locator('.design-inspector').boundingBox())!.x - stableDock.x),
    ).toBeLessThan(2);
    const writingBounds = (await title.boundingBox())!;
    await page.mouse.move(writingBounds.x + 12, writingBounds.y + 12);
    await page.mouse.down();
    await page.mouse.move(writingBounds.x + 90, writingBounds.y + 12, { steps: 3 });
    await page.mouse.up();
    await expect(title).toBeFocused();
    await title.press('ControlOrMeta+End');
    await title.pressSequentially(' changed');
    await expect(title).toHaveValue('Editable heading changed');
    await title.press('ControlOrMeta+z');
    // Browsers choose their own typing-history grouping (a character or a word).
    await expect(title).not.toHaveValue('Editable heading changed');
    await expect(frame.locator('[data-puck-component]')).toHaveCount(componentCount);
    await title.press('ControlOrMeta+Shift+z');
    await expect(title).toHaveValue('Editable heading changed');
    await title.press('ControlOrMeta+Enter');
    const component = frame
      .locator(`[data-canvas-component="${site.pages[0].blocks[1].id}"]`)
      .first();
    const toolbar = page.locator('.design-toolbar');
    const toolbarHeight = (await toolbar.boundingBox())!.height;
    await page.getByRole('button', { name: 'Page actions', exact: true }).click();
    expect(Math.abs((await toolbar.boundingBox())!.height - toolbarHeight)).toBeLessThan(2);
    // Drive a physical click in the scaled iframe. Firefox's locator auto-scrolling can
    // calculate an off-frame point for content that starts below its initial viewport.
    await component.evaluate((element) =>
      element.scrollIntoView({ block: 'start', behavior: 'instant' }),
    );
    const point = await component.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return { x: rect.x + 10, y: rect.y + 10, width: window.innerWidth };
    });
    const bounds = (await page.locator('iframe').boundingBox())!;
    const zoom = bounds.width / point.width;
    await page.mouse.click(bounds.x + point.x * zoom, bounds.y + point.y * zoom);
    await expect(page.locator('.design-more-actions')).toHaveJSProperty('open', false);
    const overlay = frame.locator('[data-puck-overlay][class*="isSelected"]');
    await expect(overlay).toHaveCount(1);
    await expect(
      overlay.locator(`[data-canvas-component="${site.pages[0].blocks[1].id}"]`),
    ).toHaveCount(1);
    const before = await component.boundingBox();
    const frameBox = (await page.locator('iframe').boundingBox())!;
    await page.mouse.move(frameBox.x + frameBox.width / 2, frameBox.y + frameBox.height / 2);
    await page.mouse.wheel(0, 160);
    await expect
      .poll(async () => before!.y - (await component.boundingBox())!.y)
      .toBeGreaterThan(50);
    await expect
      .poll(async () => {
        const a = await component.boundingBox(),
          b = await overlay.boundingBox();
        return a && b ? Math.abs(a.y - b.y) : Number.POSITIVE_INFINITY;
      })
      .toBeLessThan(3);
    expect((await component.boundingBox())!.y).toBeLessThan(before!.y - 50);
    await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toBeInViewport();
    await expect(page.locator('.design-library')).toHaveCount(0);
    await expect(page.locator('.design-inspector')).toBeInViewport();
    for (const width of [1100, 980, 1280]) {
      await page.setViewportSize({ width, height: 720 });
      await expect(
        page.getByRole('button', { name: 'Return to canvas', exact: true }),
      ).toBeInViewport();
      await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toBeInViewport();
    }
    await page.getByRole('button', { name: 'Return to canvas', exact: true }).click();
    await page.keyboard.press('Shift+F10');
    await expect(page.getByRole('menu', { name: 'Component actions', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.component-actions-trigger')).toBeFocused();
    await page.getByRole('button', { name: 'Properties', exact: true }).click();
    await page.screenshot({ path: info.outputPath('layout-desktop.png') });
    await saveLayoutAndContinue(page);
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toBeInViewport();
    await expect(page.getByRole('complementary', { name: 'Component dock' })).toHaveCount(0);
    await saveContentAndReview(page);
    await expect(
      page.getByRole('heading', { name: 'Review & publish', exact: true }),
    ).toBeInViewport();
    await expect(
      page.getByRole('button', { name: 'Publish website', exact: true }),
    ).toBeInViewport();
    const saved = await (await page.request.get('/api/admin/sites/' + site.id)).json();
    expect(walkBlocks(saved.draft.pages[0].blocks).find((b) => b.kind === 'heading')?.title).toBe(
      'Editable heading changed',
    );
    expect(saved.publishedRevision).toBeNull();
    await page.screenshot({ path: info.outputPath('review-desktop.png') });
  } finally {
    await cleanup(page, site);
  }
});

test('switching pages retains writing and draft status; saved review survives reload without reopening an editor', async ({
  page,
}) => {
  test.setTimeout(90000);
  const site = await make(page);
  try {
    await page.goto(`/studio/sites?site=${site.id}&tool=content&editor=content`);
    const frame = page.frameLocator('iframe');
    await frame.getByRole('button', { name: 'Edit heading directly' }).first().dblclick();
    await frame.getByRole('textbox', { name: 'Edit heading directly' }).fill('Changed at home');
    await page.getByRole('combobox', { name: 'Current page', exact: true }).selectOption('notes');
    await expect(page.locator('.canvas-save-state')).toHaveText('Unsaved changes');
    await expect(page).toHaveURL(/page=%2Fnotes/);
    await frame.getByRole('button', { name: 'Edit heading directly' }).first().dblclick();
    await frame.getByRole('textbox', { name: 'Edit heading directly' }).fill('Changed in notes');
    await page
      .getByRole('combobox', { name: 'Current page', exact: true })
      .selectOption(site.pages[0].id);
    await expect(
      frame.getByRole('heading', { name: 'Changed at home', exact: true }),
    ).toBeVisible();
    await closePageEditor(page);
    await expect(page).not.toHaveURL(/editor=/);
    await page.getByRole('button', { name: 'Content', exact: true }).click();
    await expect(page.locator('.canvas-save-state')).toHaveText('Unsaved changes');
    await saveContentAndReview(page);
    await expect(page).not.toHaveURL(/editor=/);
    await expect(
      page.getByRole('heading', { name: 'Review & publish', exact: true }),
    ).toBeInViewport();
    const saved = await (await page.request.get('/api/admin/sites/' + site.id)).json();
    expect(
      saved.draft.pages.map(
        (p: SiteDefinition['pages'][number]) =>
          walkBlocks(p.blocks).find((b) => b.kind === 'heading')?.title,
      ),
    ).toEqual(['Changed at home', 'Changed in notes']);
    expect(saved.publishedRevision).toBeNull();
    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'Review & publish', exact: true }),
    ).toBeInViewport();
    await expect(page.locator('.design-workbench')).toHaveCount(0);
  } finally {
    await cleanup(page, site);
  }
});

test('page and stage changes wait for media uploads and explain why they stayed in the editor', async ({
  page,
}) => {
  test.setTimeout(60000);
  const site = await make(page);
  let releaseUpload = () => {};
  const uploadReady = new Promise<void>((resolve) => {
    releaseUpload = resolve;
  });
  try {
    await page.route('**/api/admin/media?**', async (route) => {
      await uploadReady;
      await route.fulfill({ status: 503, json: { error: 'Test upload unavailable' } });
    });
    await page.goto(`/studio/sites?site=${site.id}&tool=content&editor=content`);
    await page.frameLocator('iframe').locator('.hero-art').click();
    await expect(page.getByRole('complementary', { name: 'Design inspector' })).toBeVisible();
    await page.getByLabel('Upload photograph', { exact: true }).setInputFiles({
      name: 'test.png',
      mimeType: 'image/png',
      buffer: Buffer.from('test image'),
    });
    await expect(page.getByLabel('Upload photograph', { exact: true })).toBeDisabled();
    await page
      .frameLocator('iframe')
      .getByRole('button', { name: 'Edit heading directly' })
      .first()
      .click();
    await expect(page.getByLabel('Upload photograph', { exact: true })).toBeDisabled();
    await expect(
      page.frameLocator('iframe').getByRole('textbox', { name: 'Edit heading directly' }),
    ).toHaveCount(0);
    await page.getByRole('button', { name: 'Page properties', exact: true }).click();
    await expect(page.getByLabel('Upload photograph', { exact: true })).toBeDisabled();
    await page.getByRole('button', { name: 'Layout & style', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Content & behavior', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByLabel('Upload photograph', { exact: true })).toBeDisabled();
    await page.getByRole('button', { name: 'Review & publish', exact: true }).click();
    await expect(page.locator('.design-error[role=alert]')).toContainText(
      'Wait for the current save, upload or recording',
    );
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    await page.getByRole('combobox', { name: 'Current page', exact: true }).selectOption('notes');
    await expect(page.getByRole('combobox', { name: 'Current page', exact: true })).toHaveValue(
      site.pages[0].id,
    );
    releaseUpload();
    await expect(page.getByLabel('Upload photograph', { exact: true })).toBeEnabled();
    await page.getByRole('button', { name: 'Review & publish', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Review & publish', exact: true }),
    ).toBeInViewport();
  } finally {
    releaseUpload();
    await cleanup(page, site);
  }
});

test('reusable text edits its exposed values while inherited designs have no ineffective editing controls', async ({
  page,
}) => {
  const site = await make(page, (site) => {
    const snippet = captureSnippet(
      { ...newBlock('markdown'), title: 'Shared heading', text: 'Shared writing' },
      'Reusable writing',
    );
    site.snippets.push(snippet);
    site.pages[0].blocks = [linkedInstance(snippet)];
    site.pages[0].templateId = 'article';
    site.templates[0].blocks = [{ ...newBlock('heading'), title: 'Template heading' }];
  });
  try {
    await page.goto(`/studio/sites?site=${site.id}&tool=content&editor=content`);
    const frame = page.frameLocator('iframe');
    const inherited = frame.getByRole('heading', { name: 'Template heading', exact: true });
    await expect(inherited).toBeVisible();
    await expect(inherited.getByRole('button')).toHaveCount(0);
    await frame
      .getByRole('heading', { name: 'Shared heading', exact: true })
      .getByRole('button', { name: 'Edit heading directly', exact: true })
      .click();
    await frame
      .getByRole('textbox', { name: 'Edit heading directly', exact: true })
      .fill('My own heading');
    await frame
      .getByRole('textbox', { name: 'Edit heading directly', exact: true })
      .press('ControlOrMeta+Enter');
    const inspector = page.getByRole('complementary', { name: 'Design inspector', exact: true });
    await expect(inspector).toBeVisible();
    await page.getByRole('button', { name: 'Properties', exact: true }).click();
    await expect(inspector.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue(
      'My own heading',
    );
    await expect(
      inspector.getByRole('combobox', { name: 'Pinned version', exact: true }),
    ).toHaveCount(0);
    await expect(
      inspector.getByRole('combobox', { name: 'Reusable component', exact: true }),
    ).toHaveCount(0);
    await saveContentAndReview(page);
    await expect(
      page.getByRole('heading', { name: 'Review & publish', exact: true }),
    ).toBeVisible();
    const saved = await (await page.request.get('/api/admin/sites/' + site.id)).json();
    expect(saved.draft.pages[0].blocks[0].settings.overrides.title).toBe('My own heading');
    expect(saved.draft.snippets[0].versions).toHaveLength(1);
    expect(saved.draft.snippets[0].versions[0].root.title).toBe('Shared heading');
    expect(saved.publishedRevision).toBeNull();
  } finally {
    await cleanup(page, site);
  }
});

test('navigation rails appear only while dragging navigation, + docks to top, and edge drops stay out of content', async ({
  page,
}) => {
  test.setTimeout(90000);
  const site = await make(page);
  try {
    await open(page, site);
    const frame = page.frameLocator('iframe');
    await expect(frame.locator('.frame-drop-label').first()).not.toBeVisible();
    await page.getByRole('button', { name: 'Next: add components →', exact: true }).click();
    await page
      .getByRole('combobox', { name: 'Component category', exact: true })
      .selectOption('navigation');
    await page.getByRole('button', { name: 'Add Navigation dock', exact: true }).click();
    await expect(frame.locator('.navigation-dock[data-edge="top"]')).toHaveCount(1);
    await expect(frame.locator('.surface-content .navigation-dock')).toHaveCount(0);
    const card = page.getByTestId('drawer-item:navigation');
    await card.scrollIntoViewIfNeeded();
    const rect = (await card.boundingBox())!;
    await page.mouse.move(rect.x + 30, rect.y + 20);
    await page.mouse.down();
    await page.mouse.move(rect.x + 45, rect.y + 30, { steps: 6 });
    await expect(frame.locator('.canvas-page')).toHaveClass(/navigation-drag-active/);
    const rail = frame.locator('[data-frame-edge="right"]');
    await expect(rail).toBeVisible();
    const target = (await rail.boundingBox())!;
    await page.mouse.move(target.x + target.width / 2, target.y + Math.min(80, target.height / 2), {
      steps: 30,
    });
    await page.waitForTimeout(250);
    await page.mouse.up();
    await expect(frame.locator('.navigation-dock[data-edge="right"]')).toHaveCount(1);
    await expect(frame.locator('.surface-content .navigation-dock')).toHaveCount(0);
    await expect(frame.locator('.frame-drop-label').first()).not.toBeVisible();
    await closePageEditor(page);
  } finally {
    await cleanup(page, site);
  }
});

test('document stage changes reveal their task and clipboard commands are contextual on mobile', async ({
  page,
}, info) => {
  test.setTimeout(60000);
  const site = await make(page);
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/studio/sites?site=${site.id}&tool=pages`);
    const workflow = page.getByRole('navigation', { name: 'Website workflow' });
    await expect(workflow.getByRole('button')).toHaveCount(4);
    const stagePositions = await Promise.all(
      (await workflow.getByRole('button').all()).map((button) => button.boundingBox()),
    );
    const commandPosition = (await page.locator('.editor-command-bar').boundingBox())!;
    const savePosition = (await page
      .getByRole('button', { name: 'Save draft', exact: true })
      .boundingBox())!;
    const outline = page.getByRole('navigation', { name: 'Website pages', exact: true });
    await expect(
      outline.getByRole('heading', { name: 'Pages in this website', exact: true }),
    ).toBeInViewport();
    await expect(outline.getByText('/notes', { exact: true })).not.toBeVisible();
    await outline.locator('.page-list-options > summary').click();
    await outline.getByRole('checkbox', { name: 'Show page details' }).check();
    await expect(outline.getByText('/notes', { exact: true })).toBeVisible();
    await expect(outline.getByRole('button', { name: 'Copy page', exact: true })).toHaveCount(0);
    await outline.getByRole('button', { name: 'Page actions ⋯', exact: true }).click();
    await expect(page.getByRole('menuitem', { name: 'Copy page', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.locator('.builder-utility-menu > summary').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('.builder-utility-menu')).toHaveJSProperty('open', false);
    await page.locator('.site-workshop').evaluate((el) => el.scrollTo(0, 900));
    await expect(page.getByRole('button', { name: 'Layout', exact: true })).toBeInViewport();
    await page.getByRole('button', { name: 'Layout', exact: true }).click();
    await expect(page.locator('.design-toolbar')).toBeInViewport();
    await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toBeInViewport();
    const frame = page.frameLocator('iframe');
    await page.getByRole('button', { name: 'Structure', exact: true }).click();
    await expect(frame.getByText('An introduction.', { exact: true })).toHaveCount(0);
    await expect(frame.locator('[data-structure-component=hero]')).toBeVisible();
    await page.getByRole('button', { name: 'Page content', exact: true }).click();
    await expect(frame.getByText('An introduction.', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({ path: info.outputPath('layout-mobile.png') });
    for (const stage of ['Content', 'Review & publish', 'Pages']) {
      const navigation = page.getByRole('navigation', { name: 'Website workflow' });
      await navigation.getByRole('button', { name: stage, exact: true }).click();
      for (const [selector, expected] of [
        [page.locator('.editor-command-bar'), commandPosition],
        [page.getByRole('button', { name: 'Save draft', exact: true }), savePosition],
      ] as const) {
        const position = (await selector.boundingBox())!;
        for (const dimension of ['x', 'y', 'width', 'height'] as const)
          expect(
            Math.abs(position[dimension] - expected[dimension]),
            `${stage} command ${dimension}`,
          ).toBeLessThan(2);
      }
      for (const [index, button] of (await navigation.getByRole('button').all()).entries()) {
        const position = (await button.boundingBox())!,
          expected = stagePositions[index]!;
        for (const dimension of ['x', 'y', 'width', 'height'] as const)
          expect(
            Math.abs(position[dimension] - expected[dimension]),
            `${stage} button ${index} ${dimension}: ${position[dimension]} vs ${expected[dimension]}`,
          ).toBeLessThan(2);
      }
    }
  } finally {
    await cleanup(page, site);
  }
});

test('Content skips page frames, drills into groups, double-clicks text and moves selected objects between sections', async ({
  page,
}, info) => {
  test.setTimeout(90000);
  const title = { ...newBlock('heading'), title: 'Move this heading' };
  const left = {
    ...newBlock('layout'),
    title: 'Left section',
    settings: { columns: 1 as const },
    children: [
      {
        ...newBlock('layout'),
        title: 'Nested group',
        settings: { columns: 1 as const },
        children: [title],
      },
    ],
  };
  const right = {
    ...newBlock('layout'),
    title: 'Right section',
    settings: { columns: 1 as const },
    children: [{ ...newBlock('markdown'), title: 'Destination', text: 'Drop content here.' }],
  };
  const background = {
    ...newBlock('layout'),
    title: 'Page layout',
    settings: { columns: 2 as const },
    children: [left, right],
  };
  const site = await make(page, (s) => {
    s.pages[0].blocks = [background];
  });
  try {
    await page.goto(`/studio/sites?site=${site.id}&tool=content&editor=content`);
    const frame = page.frameLocator('iframe'),
      component = (id: string) => frame.locator(`.canvas-module[data-canvas-component="${id}"]`);
    const trigger = frame
      .getByRole('button', { name: 'Edit heading directly', exact: true })
      .filter({ hasText: 'Move this heading' });
    await trigger.click();
    const selected = frame.locator('[data-puck-overlay][class*="isSelected"]');
    await expect(selected.locator('[data-canvas-component]').first()).toHaveAttribute(
      'data-canvas-component',
      left.id,
    );
    await expect(component(background.id)).toHaveAttribute('data-layout-background', 'true');
    await expect(page.getByRole('navigation', { name: 'Selected component path' })).toContainText(
      'Left section',
    );
    await trigger.dblclick();
    const text = frame.getByRole('textbox', { name: 'Edit heading directly', exact: true });
    await expect(text).toBeFocused();
    await text.fill('Moved and edited');
    await text.press('ControlOrMeta+Enter');
    const border = component(title.id).locator('.selection-drag-border');
    await expect(border).toBeVisible();
    const source = (await border.boundingBox())!,
      target = (await component(right.id).boundingBox())!;
    await page.mouse.move(source.x + 2, source.y + source.height / 2);
    await page.mouse.down();
    await page.mouse.move(source.x + 16, source.y + source.height / 2 + 6, { steps: 6 });
    await page.waitForTimeout(180);
    await page.mouse.move(
      target.x + target.width / 2,
      target.y + Math.max(15, target.height - 12),
      { steps: 25 },
    );
    await page.waitForTimeout(180);
    await page.mouse.up();
    await expect(
      component(right.id).getByRole('heading', { name: 'Moved and edited', exact: true }),
    ).toBeVisible();
    await expect(
      component(left.id).getByRole('heading', { name: 'Moved and edited', exact: true }),
    ).toHaveCount(0);
    await page.getByRole('button', { name: '↶ Undo', exact: true }).click();
    await expect(
      component(left.id).getByRole('heading', { name: 'Moved and edited', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: '↷ Redo', exact: true }).click();
    await expect(
      component(right.id).getByRole('heading', { name: 'Moved and edited', exact: true }),
    ).toBeVisible();
    await page.screenshot({ path: info.outputPath('content-selection.png') });
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.locator('.canvas-save-state')).toHaveText('Saved private draft');
    const saved = await (await page.request.get('/api/admin/sites/' + site.id)).json();
    expect(
      saved.draft.pages[0].blocks[0].children[1].children.some(
        (b: { id: string }) => b.id === title.id,
      ),
    ).toBe(true);
    expect(saved.publishedRevision).toBeNull();
  } finally {
    await cleanup(page, site);
  }
});

test('shared header, movable writing and automatic internal previews are editable from the canvas', async ({
  page,
}) => {
  test.setTimeout(120000);
  const site = await make(page, (s) => {
    s.pages[0].blocks = [
      { ...newBlock('hero'), title: 'A mixed personal blog', text: 'An introduction.' },
      { ...newBlock('markdown'), title: 'Another section', text: 'Other writing.' },
      {
        ...newBlock('page-embed'),
        title: 'Embedded notes',
        href: '/notes',
        settings: { pageId: 'notes' },
      },
      {
        ...newBlock('links'),
        title: 'Read my notes',
        href: '/notes',
        settings: { pageId: 'notes' },
      },
    ];
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await open(page, site);
    await page.getByRole('button', { name: 'Page content', exact: true }).click();
    let frame = page.frameLocator('iframe');
    await frame.getByRole('button', { name: 'Edit website header', exact: true }).click();
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    const inspector = page.getByRole('complementary', { name: 'Design inspector' });
    await expect(
      inspector.getByRole('heading', { name: 'Website header', exact: true }),
    ).toBeVisible();
    await inspector.getByLabel('Website name', { exact: true }).fill('My renamed blog');
    await expect(frame.locator('.brand')).toContainText('MY RENAMED BLOG');
    const brandPng = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = c.height = 4;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#d8b09b';
      ctx.fillRect(0, 0, 4, 4);
      return c.toDataURL('image/png').split(',')[1];
    });
    await inspector.locator('input[type=file]').setInputFiles({
      name: 'brand.png',
      mimeType: 'image/png',
      buffer: Buffer.from(brandPng, 'base64'),
    });
    await expect(frame.locator('.brand-image')).toHaveAttribute('src', /^\/api\/media\//);
    await page.getByRole('button', { name: 'Layout', exact: true }).click();
    const hero = frame.locator(
      `.canvas-module[data-canvas-component="${site.pages[0].blocks[0].id}"]`,
    );
    await hero.getByRole('button', { name: 'Edit heading directly', exact: true }).click();
    await hero.getByRole('button', { name: 'Edit heading directly', exact: true }).click();
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    frame = page.frameLocator('iframe');
    const input = frame.getByRole('textbox', { name: 'Edit heading directly', exact: true });
    await expect(input).toBeVisible();
    await input.fill('My movable title');
    await input.press('Escape');
    const heading = hero.locator('.canvas-module.block-heading');
    await expect(input).toHaveCount(0);
    await heading.locator('.selection-drag-border').click({ position: { x: 1, y: 1 } });
    const before = await heading.getAttribute('data-canvas-component');
    await page.keyboard.press('Control+c');
    await expect(page.getByRole('status').filter({ hasText: /copied/i })).toBeVisible();
    // Drag the actual title's selected border below the writing inside its own section.
    await hero
      .locator('.block-markdown')
      .evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const border = heading.locator('.selection-drag-border');
    const source = (await border.boundingBox())!,
      body = (await hero.locator('.block-markdown').boundingBox())!;
    await page.mouse.move(source.x + 2, source.y + source.height / 2);
    await page.mouse.down();
    await page.mouse.move(source.x + 18, source.y + source.height / 2 + 8, { steps: 6 });
    await page.waitForTimeout(180);
    await page.mouse.move(body.x + body.width / 2, body.y + body.height * 0.75, { steps: 25 });
    await expect(hero.locator('[data-puck-line-placeholder]')).toBeVisible();
    await page.mouse.up();
    await expect(hero.locator('.canvas-module').first()).toHaveClass(/block-markdown/);
    await expect(hero.locator('.block-heading')).toHaveCount(1);
    const other = frame.locator(
      `.canvas-module[data-canvas-component="${site.pages[0].blocks[1].id}"]`,
    );
    await other.click({ position: { x: 4, y: 4 } });
    await expect(page.getByRole('navigation', { name: 'Selected component path' })).toContainText(
      'Another section',
    );
    await page.keyboard.press('Control+v');
    await expect(
      other.locator('.block-heading').filter({ hasText: 'My movable title' }),
    ).toContainText('My movable title');
    await expect(
      other.locator('.block-heading').filter({ hasText: 'My movable title' }),
    ).not.toHaveAttribute('data-canvas-component', before!);
    const otherBody = other.locator('.canvas-module.block-markdown').first();
    await otherBody.click({ position: { x: 3, y: 3 } });
    await page.keyboard.press('Control+v');
    await expect(other.locator('.block-heading')).toHaveCount(3);
    await expect(otherBody.locator('.canvas-module')).toHaveCount(0);
    await page.getByRole('button', { name: '↶ Undo', exact: true }).click();
    await expect(other.locator('.block-heading')).toHaveCount(2);
    await page.getByRole('button', { name: '↷ Redo', exact: true }).click();
    await expect(other.locator('.block-heading')).toHaveCount(3);
    await expect(
      frame.locator('[data-preview-page]').filter({ hasText: 'Notes writing.' }),
    ).toHaveCount(2);
    const link = frame.locator(
      `.canvas-module[data-canvas-component="${site.pages[0].blocks[3].id}"]`,
    );
    await link.click({ button: 'right', position: { x: 12, y: 12 } });
    // Right-click retains Actions after entering Content; Configure opens the same properties.
    const configure = page.getByRole('menuitem', { name: /configure|properties/i });
    if (await configure.count()) await configure.first().click();
    await expect(inspector.getByLabel('Link appearance')).toBeVisible();
    await inspector.getByLabel('Link to a page').selectOption(site.pages[0].id);
    await expect(link.locator('[data-preview-page]')).toHaveAttribute(
      'data-preview-page',
      site.id + ':' + site.pages[0].id,
    );
    await inspector.getByLabel('Link to a page').selectOption('notes');
    await expect(link.locator('[data-preview-page]')).toContainText('Notes writing.');
    await inspector.getByLabel('Link appearance').selectOption('custom');
    await expect(link.locator('[data-preview-page]')).toHaveCount(0);
    await inspector.getByLabel('Link appearance').selectOption('auto');
    await expect(link.locator('[data-preview-page]')).toHaveCount(1);
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.locator('.canvas-save-state')).toHaveText('Saved private draft');
    const savedRecord = await (await page.request.get('/api/admin/sites/' + site.id)).json();
    const saved = savedRecord.draft;
    expect(saved.name).toBe('My renamed blog');
    expect(saved.logoUrl).toMatch(/^\/api\/media\//);
    expect((await page.request.get(saved.logoUrl)).ok()).toBe(true);
    expect(saved.pages[0].blocks[0].children[0].kind).toBe('markdown');
    expect(
      saved.pages[0].blocks[1].children.filter((b: { kind: string }) => b.kind === 'heading'),
    ).toHaveLength(3);
    // An older linked copy may still have fixed fields after its base has gained movable parts.
    const copy = duplicatePage(site, site.pages[0]);
    copy.title = 'Copied blog';
    copy.blocks[0].text = 'Writing that belongs only to the copy.';
    saved.pages.push(copy);
    expect(
      (
        await page.request.put('/api/admin/sites/' + site.id, {
          headers: { origin },
          data: { revision: savedRecord.revision, definition: saved },
        })
      ).ok(),
    ).toBe(true);
    await page.goto(
      `/studio/sites?site=${site.id}&page=${encodeURIComponent(copy.path)}&tool=design&editor=layout`,
    );
    await frame.getByRole('button', { name: 'Edit website header', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Website header', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Layout', exact: true }).click();
    await frame.locator('.hero-art').first().click();
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    await expect(page.locator('[data-property-field=imageUrl]')).toBeInViewport();
    await page.getByRole('button', { name: 'Layout', exact: true }).click();
    await frame
      .getByRole('heading', { name: 'My movable title', exact: true })
      .first()
      .getByRole('button', { name: 'Edit heading directly' })
      .dblclick();
    await expect(page.locator('.editor-mode-content')).toBeVisible();
    const localWriting = frame.getByRole('textbox', { name: 'Edit heading directly', exact: true });
    await expect(localWriting).toHaveValue('A mixed personal blog');
    await expect(localWriting).toBeInViewport();
    await localWriting.fill('Edited only in the copy');
    await localWriting.press('Escape');
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Review shared layout changes' })).toHaveCount(0);
    await expect(page.locator('.canvas-save-state')).toHaveText('Saved private draft');
    const family = (await (await page.request.get('/api/admin/sites/' + site.id)).json()).draft;
    expect(walkBlocks(family.pages[0].blocks).find((b) => b.kind === 'heading')?.title).toBe(
      'My movable title',
    );
    expect(
      walkBlocks(family.pages.find((p: { id: string }) => p.id === copy.id).blocks).find(
        (b) => b.kind === 'heading',
      )?.title,
    ).toBe('Edited only in the copy');
    expect(
      walkBlocks(family.pages.find((p: { id: string }) => p.id === copy.id).blocks).some(
        (b) => b.text === 'Writing that belongs only to the copy.',
      ),
    ).toBe(true);
    expect(errors).toEqual([]);
  } finally {
    await cleanup(page, site);
  }
});

test('atomic toolbar, contextual insertion and directional sections share stable history and independent view links', async ({
  page,
}) => {
  test.setTimeout(120000);
  const { newSection, newText } = await import('../lib/section-layout');
  const section = newSection(),
    text = newText();
  const nativeButton = {
    ...newBlock('button'),
    title: 'Existing destination',
    href: 'https://example.com',
    settings: { action: 'navigate' as const },
  };
  text.text = 'Starting text';
  section.children = [text];
  const site = await make(page, (s) => {
    s.pages[0].blocks = [section];
    s.pages[1].blocks.push(nativeButton);
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await open(page, site);
    const toolbar = page.getByRole('toolbar', { name: 'Insert and format objects' });
    await expect(toolbar).toBeInViewport();
    const frame = page.frameLocator('iframe');
    const parent = frame.locator(`[data-canvas-component="${section.id}"]`);
    const writing = frame.locator(`[data-canvas-component="${text.id}"]`);
    await writing.hover();
    const plus = writing.getByRole('button', { name: 'Insert after this object', exact: true });
    await expect(plus).toHaveCSS('opacity', '1');
    await plus.click();
    const menu = page.getByRole('group', { name: 'Choose an object to insert' });
    await expect(menu).toBeVisible();
    await menu.getByRole('button', { name: 'Text', exact: true }).click();
    await expect(frame.locator('.text-object')).toHaveCount(2);
    await toolbar
      .getByRole('combobox', { name: 'Text style', exact: true })
      .selectOption('heading');
    await expect(frame.locator('.text-style-heading')).toHaveCount(1);
    await toolbar.getByRole('combobox', { name: 'Heading level' }).selectOption('1');
    await expect(frame.locator('.text-style-heading h1')).toBeVisible();
    await page.getByRole('button', { name: '↶ Undo', exact: true }).click();
    await expect(frame.locator('.text-style-heading h2')).toBeVisible();
    await page.getByRole('button', { name: '↶ Undo', exact: true }).click();
    await expect(frame.locator('.text-style-heading')).toHaveCount(0);
    await page.getByRole('button', { name: '↶ Undo', exact: true }).click();
    await expect(frame.locator('.text-object')).toHaveCount(1);
    await page.locator('.design-workbench').focus();
    await page.keyboard.press('/');
    await expect(menu.getByRole('textbox', { name: 'Find an object or preset' })).toBeFocused();
    // The insertion popover covers the centre of this wide text field; use its visible edge.
    await writing
      .getByRole('button', { name: 'Edit text directly' })
      .click({ position: { x: 8, y: 10 } });
    await expect(menu).toHaveCount(0);
    await toolbar.getByRole('button', { name: 'Add View', exact: true }).click();
    await expect(frame.locator('.canvas-module')).toHaveCount(3);
    await toolbar.getByRole('button', { name: '↗ Link', exact: true }).click();
    const links = page.locator('.object-link-menu');
    await links.getByRole('combobox', { name: 'Link to a page' }).selectOption('notes');
    await links.getByRole('button', { name: 'Close link controls' }).click();
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.locator('.canvas-save-state')).toHaveText('Saved private draft');
    let saved = (await (await page.request.get('/api/admin/sites/' + site.id)).json()).draft;
    const view = walkBlocks(saved.pages[0].blocks).find((b) => b.kind === 'page-embed')!;
    expect(view.settings.linkPageId).toBe('notes');
    expect(view.settings.linkHref).toBe('/notes');
    expect(view.href).toBe(''); // A click destination must not change which page a View displays.

    // A native drop at the right edge previews exactly that split and uses the same tree operation.
    const other = newSection();
    await parent.evaluate(
      (el, payload) => {
        const win = el.ownerDocument.defaultView!;
        const transfer = new win.DataTransfer();
        transfer.setData('application/x-in-between-object', JSON.stringify(payload));
        const r = el.getBoundingClientRect();
        const init = {
          bubbles: true,
          cancelable: true,
          dataTransfer: transfer,
          clientX: r.right - 2,
          clientY: r.top + r.height / 2,
        };
        el.dispatchEvent(new win.DragEvent('dragover', init));
        if (el.getAttribute('data-object-drop') !== 'right')
          throw Error('Wrong directional preview');
        el.dispatchEvent(new win.DragEvent('drop', init));
      },
      { siteId: site.id, block: other },
    );
    await expect(
      frame.locator(`.canvas-module[data-canvas-component="${other.id}"]`),
    ).toBeVisible();
    await expect(frame.locator('.module-columns-2').first()).toBeVisible();
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.locator('.canvas-save-state')).toHaveText('Saved private draft');
    saved = (await (await page.request.get('/api/admin/sites/' + site.id)).json()).draft;
    expect(saved.pages[0].blocks[0].settings.columns).toBe(2);
    expect(saved.pages[0].blocks[0].children.map((b: { id: string }) => b.id)).toEqual([
      section.id,
      other.id,
    ]);
    const preview = await page.context().newPage();
    try {
      await preview.goto(`/studio/sites/${site.id}/preview/`);
      await expect(preview.locator('.linked-object')).toHaveCount(1);
      await expect(preview.locator('.linked-object .page-embed h3 a')).toHaveCount(0);
      await preview.locator('.linked-object').click();
      await expect(preview).toHaveURL(new RegExp(`/preview/notes$`));
    } finally {
      await preview.close();
    }
    // Real cross-frame native dragging uses the Section source and an edge of a nested Section.
    await toolbar.getByRole('button', { name: 'Insert…', exact: true }).click();
    await expect(menu).toBeVisible();
    await parent.scrollIntoViewIfNeeded();
    const source = toolbar.getByRole('button', { name: 'Add Section', exact: true });
    await source.evaluate((el) =>
      el.addEventListener(
        'dragstart',
        () => {
          (el as HTMLElement).dataset.nativeDragStarted = 'yes';
        },
        { once: true },
      ),
    );
    const start = await source.boundingBox(),
      end = await parent.boundingBox();
    await page.mouse.move(start!.x + start!.width / 2, start!.y + start!.height / 2);
    await page.mouse.down();
    await page.mouse.move(start!.x + start!.width / 2 + 12, start!.y + start!.height / 2 + 8, {
      steps: 5,
    });
    await page.mouse.move(end!.x + end!.width - 4, end!.y + end!.height / 2, { steps: 30 });
    await page.mouse.move(end!.x + end!.width - 3, end!.y + end!.height / 2, { steps: 3 });
    await expect(source).toHaveAttribute('data-native-drag-started', 'yes');
    await expect(menu).toHaveCount(0);
    await expect(parent).toHaveAttribute('data-object-drop', 'right');
    await page.mouse.up();
    await expect(frame.locator('.canvas-module.block-layout')).toHaveCount(4);
    await page.getByRole('button', { name: '↶ Undo', exact: true }).click();
    await expect(frame.locator('.canvas-module.block-layout')).toHaveCount(3);
    await page.screenshot({ path: '/workspace/scratch/sections-desktop.png' });
    await page.locator('.canvas-page-picker select').selectOption('notes');
    await frame.locator(`.canvas-module[data-canvas-component="${nativeButton.id}"]`).click();
    await toolbar.getByRole('button', { name: '↗ Link', exact: true }).click();
    await expect(links.getByRole('textbox', { name: 'Link address' })).toHaveValue(
      'https://example.com',
    );
    await links.getByRole('combobox', { name: 'Link to a page' }).selectOption(site.pages[0].id);
    await links.getByRole('button', { name: 'Close link controls' }).click();
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.locator('.canvas-save-state')).toHaveText('Saved private draft');
    const nativeSaved = (
      await (await page.request.get('/api/admin/sites/' + site.id)).json()
    ).draft.pages[1].blocks.find((b: { id: string }) => b.id === nativeButton.id);
    expect(nativeSaved.href).toBe('/');
    expect(nativeSaved.settings.pageId).toBe(site.pages[0].id);
    expect(nativeSaved.settings.linkHref).toBeUndefined();
    await page.locator('.canvas-page-picker select').selectOption(site.pages[0].id);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(toolbar).toBeInViewport();
    await toolbar.getByRole('button', { name: 'Insert…', exact: true }).click();
    await expect(menu).toBeInViewport();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await page.screenshot({ path: '/workspace/scratch/sections-mobile.png' });
    await page.setViewportSize({ width: 667, height: 375 });
    await toolbar.getByRole('button', { name: 'Insert…', exact: true }).click();
    await expect(menu).toBeVisible();
    const popup = await menu.boundingBox();
    expect(popup!.y + popup!.height).toBeLessThanOrEqual(375);
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    await cleanup(page, site);
  }
});
