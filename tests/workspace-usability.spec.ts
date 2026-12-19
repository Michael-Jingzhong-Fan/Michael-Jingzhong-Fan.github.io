import { expect } from './support/fields';
import { test, type Page } from '@playwright/test';
import { ownerKey } from './support/config';
import { buildBlogKit } from '../lib/blog-kits';
import { newBlock } from '../lib/site-builder';
const headers = { origin: 'http://127.0.0.1:3000' };
async function fixture(page: Page) {
  page.setDefaultTimeout(12000);
  expect(
    (await page.request.post('/api/auth/login', { headers, data: { key: ownerKey } })).ok(),
  ).toBe(true);
  const kit = buildBlogKit(
    'flow-' + crypto.randomUUID().slice(0, 8),
    'Usability notebook',
    'film-ranked',
  );
  kit.site.pages[0].blocks.unshift({ ...newBlock('hero'), title: 'A visible page' });
  kit.site.pages[0].blocks.push(
    ...Array.from({ length: 8 }, (_, i) => ({
      ...newBlock('markdown'),
      title: 'Section ' + i,
      text: 'Longer writing.\n\n'.repeat(20),
    })),
  );
  expect((await page.request.post('/api/admin/site-kits', { headers, data: kit })).ok()).toBe(true);
  return { ...kit, id: kit.site.id };
}
async function cleanup(page: Page, id: string) {
  const current = await page.request.get('/api/admin/sites/' + id);
  if (current.ok())
    await page.request.delete(
      `/api/admin/sites/${id}?revision=${(await current.json()).revision}`,
      { headers },
    );
}
test('short screens retain useful work space and pinned commands; File and properties stay inside the viewport', async ({
  page,
}, info) => {
  test.setTimeout(90000);
  const kit = await fixture(page);
  try {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto(`/studio/sites?site=${kit.id}&tool=pages`);
    const commands = page.locator('.builder-command-bar');
    await expect(commands).toBeVisible();
    expect((await commands.boundingBox())!.height).toBeLessThan(185);
    await page.locator('.site-workshop').evaluate((el) => (el.scrollTop = el.scrollHeight));
    expect(Math.abs((await commands.boundingBox())!.y)).toBeLessThan(1);
    await expect(commands.getByRole('button', { name: 'Share', exact: true })).toBeInViewport({
      ratio: 1,
    });
    await page.getByRole('button', { name: 'File', exact: true }).click();
    const file = page.getByRole('menu', { name: 'File', exact: true });
    await expect(file).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('End');
    await expect(
      file.getByRole('menuitem', { name: 'Website colors & fonts…', exact: true }),
    ).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'File', exact: true })).toBeFocused();
    await page.goto(`/studio/sites?site=${kit.id}&tool=content&editor=content`);
    await expect(page.locator('.design-toolbar')).toBeVisible();
    expect((await page.locator('.design-toolbar').boundingBox())!.height).toBeLessThan(115);
    await expect
      .poll(async () => (await page.locator('.design-viewport').boundingBox())?.height || 0)
      .toBeGreaterThan(140);
    const frame = page.frameLocator('iframe');
    await frame
      .getByRole('button', { name: 'Edit heading directly', exact: true })
      .first()
      .dblclick();
    await frame
      .getByRole('textbox', { name: 'Edit heading directly', exact: true })
      .press('ControlOrMeta+Enter');
    const inspector = page.getByRole('complementary', { name: 'Design inspector', exact: true });
    await expect(inspector).toBeVisible();
    await expect(inspector).toBeVisible();
    expect((await inspector.boundingBox())!.y).toBeGreaterThanOrEqual(
      (await page.locator('.design-toolbar').boundingBox())!.height,
    );
    await expect(page.getByRole('button', { name: 'Page properties', exact: true })).toBeInViewport(
      { ratio: 1 },
    );
    await page.screenshot({ path: info.outputPath('short-screen-editor.png') });
  } finally {
    await cleanup(page, kit.id);
  }
});
test('Entries keeps section actions visible, reveals tool switches, and edits saved entries through private drafts', async ({
  page,
}, info) => {
  test.setTimeout(90000);
  const kit = await fixture(page),
    source = kit.resources[0].id;
  let original: { id: string; body: string; revision: number } | undefined;
  try {
    for (let i = 0; i < 12; i++) {
      const r = await page.request.post(`/api/admin/sites/${kit.id}/resources/${source}/records`, {
        headers,
        data: { title: 'Film ' + i, body: 'Original published writing.', values: {} },
      });
      expect(r.ok()).toBe(true);
      if (i === 0) original = await r.json();
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/studio/write?site=${kit.id}&source=${source}`);
    const body = page.locator('.authoring-body'),
      commands = page.locator('.authoring-command-bar');
    const saved = page.getByRole('region', { name: 'Current entries', exact: true });
    await expect(saved.getByRole('button', { name: 'Edit Film 0', exact: true })).toBeVisible();
    await body.evaluate((el) => (el.scrollTop = el.scrollHeight));
    expect((await commands.boundingBox())!.y).toBe(0);
    await expect(commands.getByRole('combobox', { name: 'Section', exact: true })).toBeInViewport({
      ratio: 1,
    });
    await expect(
      commands.getByRole('button', { name: 'Add entry here', exact: true }),
    ).toBeInViewport({ ratio: 1 });
    await commands.getByRole('button', { name: 'Media', exact: true }).click();
    await expect(body.getByRole('heading', { name: 'Media library', exact: true })).toBeInViewport({
      ratio: 1,
    });
    expect(await body.evaluate((el) => el.scrollTop)).toBe(0);
    await page.reload();
    await expect(commands.getByRole('button', { name: 'Media', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await commands.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(
      body.getByRole('heading', { name: 'Search this document', exact: true }),
    ).toBeInViewport({ ratio: 1 });
    await commands.getByRole('button', { name: 'Entries', exact: true }).click();
    await saved.getByRole('button', { name: 'Edit Film 0', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit entry', exact: true });
    await dialog
      .getByRole('textbox', { name: 'Writing', exact: true })
      .fill('A private revision from Entries.');
    await dialog.getByRole('button', { name: 'Save entry', exact: true }).click();
    await expect(dialog).not.toBeVisible();
    await saved.getByRole('button', { name: 'Review drafts', exact: true }).click();
    await expect(
      body.locator('.entry-drafts').getByRole('heading', { name: 'Film 0', exact: true }),
    ).toBeInViewport();
    const records = await (
      await page.request.get(`/api/sites/${kit.id}/resources/${source}`)
    ).json();
    expect(records.records.find((r: { id: string }) => r.id === original!.id).body).toBe(
      original!.body,
    );
    const drafts = await (
      await page.request.get(`/api/admin/sites/${kit.id}/resources/${source}/drafts`)
    ).json();
    expect(
      drafts.drafts.some(
        (d: { record: { body: string } }) => d.record.body === 'A private revision from Entries.',
      ),
    ).toBe(true);
    await page.screenshot({ path: info.outputPath('entries-mobile.png') });
  } finally {
    await cleanup(page, kit.id);
  }
});
test('secondary workspace navigation stays compact and opens conventional keyboard-accessible tools', async ({
  page,
}) => {
  const kit = await fixture(page);
  try {
    for (const size of [
      { width: 390, height: 568 },
      { width: 844, height: 390 },
    ]) {
      await page.setViewportSize(size);
      await page.goto('/studio/examples');
      const nav = page.getByRole('navigation', { name: 'Workspace navigation', exact: true });
      await expect(nav.locator(':scope > strong')).toHaveText('Template examples');
      await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
      expect(Math.abs((await nav.boundingBox())!.y)).toBeLessThan(1);
      await nav.getByRole('button', { name: 'Workspace tools', exact: true }).click();
      const tools = page.getByRole('menu', { name: 'Workspace tools', exact: true });
      await expect(tools).toBeInViewport({ ratio: 1 });
      await page.keyboard.press('End');
      await expect(
        tools.getByRole('menuitem', { name: 'Customize editor', exact: true }),
      ).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(nav.getByRole('button', { name: 'Workspace tools', exact: true })).toBeFocused();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
    }
  } finally {
    await cleanup(page, kit.id);
  }
});
test('media pagination reveals the new page, prevents repeated loading clicks and explains empty results', async ({
  page,
}) => {
  const kit = await fixture(page);
  let failPage = true;
  try {
    await page.route('**/api/admin/media-library?**', async (route) => {
      const url = new URL(route.request().url());
      const offset = Number(url.searchParams.get('offset') || 0),
        query = url.searchParams.get('q');
      if (offset === 50 && failPage) {
        failPage = false;
        await route.fulfill({ status: 503, json: { error: 'Media page unavailable' } });
        return;
      }
      await route.fulfill({
        json: {
          media: query
            ? []
            : Array.from({ length: 12 }, (_, i) => ({
                id: crypto.randomUUID(),
                label: `Photo ${offset + i}`,
                imageUrl: '/icon.svg',
                siteId: kit.id,
                uses: 0,
                canRename: false,
              })),
          hasMore: offset === 0 && !query,
        },
      });
    });
    await page.goto(`/studio/write?site=${kit.id}&view=media`);
    const body = page.locator('.authoring-body');
    await expect(body.getByText('Photo 0', { exact: true })).toBeVisible();
    await body.getByRole('button', { name: 'More images', exact: true }).click();
    await expect(body.getByRole('alert')).toBeInViewport();
    await expect(body.getByRole('button', { name: 'More images', exact: true })).toBeDisabled();
    await body.getByRole('button', { name: 'Retry loading images', exact: true }).click();
    await expect(body.getByText('Photo 50', { exact: true })).toBeVisible();
    await expect(
      body.getByRole('heading', { name: 'Media library', exact: true }),
    ).toBeInViewport();
    expect(await body.evaluate((el) => el.scrollTop)).toBeLessThan(40);
    await body
      .getByRole('searchbox', { name: 'Find labelled images', exact: true })
      .fill('No match');
    await expect(body.getByText('No images match this search.', { exact: true })).toBeVisible();
    await expect(body.getByRole('button', { name: 'More images', exact: true })).toBeDisabled();
  } finally {
    await cleanup(page, kit.id);
  }
});

test('shared-template editing opens the matching design without losing local page writing and retains selection on reload', async ({
  page,
}) => {
  test.setTimeout(60000);
  const kit = await fixture(page);
  let popup: Page | undefined;
  try {
    const current = await (await page.request.get('/api/admin/sites/' + kit.id)).json();
    const definition = current.draft;
    definition.templates.push(
      ...['one', 'two'].map((name) => ({
        id: 'shared-' + name,
        name: 'Shared layout ' + name,
        blocks: [{ ...newBlock('heading'), title: 'Shared heading ' + name }],
        navigationStyle: 'inherit',
        composition: 'stack',
        navigation: [],
      })),
    );
    definition.pages[0].templateId = 'shared-two';
    expect(
      (
        await page.request.put('/api/admin/sites/' + kit.id, {
          headers,
          data: { revision: current.revision, definition },
        })
      ).ok(),
    ).toBe(true);
    await page.goto(`/studio/sites?site=${kit.id}&tool=content&editor=content`);
    const frame = page.frameLocator('iframe');
    const hero = frame.locator(
      `.canvas-module[data-canvas-component="${kit.site.pages[0].blocks[0].id}"]`,
    );
    await hero.getByRole('button', { name: 'Edit heading directly', exact: true }).dblclick();
    await hero
      .getByRole('textbox', { name: 'Edit heading directly', exact: true })
      .fill('Unsaved local page writing');
    await hero
      .getByRole('textbox', { name: 'Edit heading directly', exact: true })
      .press('ControlOrMeta+Enter');
    const next = page.waitForEvent('popup');
    await frame.getByRole('link', { name: 'Edit shared template ↗', exact: true }).click();
    popup = await next;
    await expect(popup.getByRole('heading', { name: 'Page templates', exact: true })).toBeVisible();
    await expect(popup.getByRole('combobox', { name: 'Template', exact: true })).toHaveFieldValue(
      String(definition.templates.length - 1),
    );
    await expect(page.locator('.canvas-save-state')).toHaveText(
      /Waiting to save|Saving|All changes saved/,
    );
    await expect(
      hero.getByRole('button', { name: 'Edit heading directly', exact: true }),
    ).toHaveText('Unsaved local page writing');
    await popup
      .getByRole('combobox', { name: 'Template', exact: true })
      .selectOption(String(definition.templates.length - 2));
    await popup.reload();
    await expect(popup.getByRole('combobox', { name: 'Template', exact: true })).toHaveFieldValue(
      String(definition.templates.length - 2),
    );
    const saved = await (await page.request.get('/api/admin/sites/' + kit.id)).json();
    expect(saved.revision).toBeGreaterThanOrEqual(current.revision + 1);
    expect(saved.publishedRevision).toBeNull();
  } finally {
    await popup?.close();
    await cleanup(page, kit.id);
  }
});

test('an embedded Entries component keeps its commands fixed while its own content scrolls', async ({
  page,
}) => {
  const kit = await fixture(page);
  try {
    const saved = await (await page.request.get('/api/admin/sites/' + kit.id)).json();
    saved.draft.pages[0].blocks = [newBlock('authoring')];
    expect(
      (
        await page.request.put('/api/admin/sites/' + kit.id, {
          headers,
          data: { revision: saved.revision, definition: saved.draft },
        })
      ).ok(),
    ).toBe(true);
    await page.goto(`/studio/sites/${kit.id}/preview/`);
    const workspace = page.locator('.authoring-workspace:not(.standalone-entry-workspace)');
    await expect(workspace).toBeVisible();
    const commands = workspace.locator('.authoring-command-bar'),
      body = workspace.locator('.authoring-body');
    await expect(
      workspace.getByRole('region', { name: 'Current entries', exact: true }),
    ).toBeVisible();
    const start = (await commands.boundingBox())!.y;
    await body.evaluate((el) => (el.scrollTop = el.scrollHeight));
    expect((await commands.boundingBox())!.y).toBe(start);
    expect(await body.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await commands.getByRole('button', { name: 'Media', exact: true }).click();
    await expect(body.getByRole('heading', { name: 'Media library', exact: true })).toBeVisible();
    expect(await body.evaluate((el) => el.scrollTop)).toBe(0);
  } finally {
    await cleanup(page, kit.id);
  }
});
