import { openBuilderTools } from './support/editor';
import { test, expect, type Page } from '@playwright/test';
import { ownerKey } from './support/config';
import { buildBlogKit } from '../lib/blog-kits';
import { buildExampleSite } from '../lib/template-examples';
const origin = 'http://127.0.0.1:3000';
test.use({ actionTimeout: 15000 });
async function setup(page: Page, examples = false) {
  expect(
    (
      await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } })
    ).ok(),
  ).toBe(true);
  const id = 'ux-' + crypto.randomUUID().slice(0, 8),
    kit = examples ? buildExampleSite(id) : buildBlogKit(id, 'Film journal', 'film-ranked');
  const r = await page.request.post('/api/admin/site-kits', { headers: { origin }, data: kit });
  expect(r.ok(), await r.text()).toBe(true);
  return { id, ...kit };
}
async function remove(page: Page, id: string) {
  const r = await page.request.get('/api/admin/sites/' + id);
  if (!r.ok()) return;
  const s = await r.json();
  await page.request.delete(`/api/admin/sites/${id}?revision=${s.revision}`, {
    headers: { origin },
  });
}
test('editing from the bottom of a long page is visible with persistent actions and section-specific lookup', async ({
  page,
}) => {
  test.setTimeout(90000);
  const kit = await setup(page),
    source = kit.resources[0].id;
  try {
    for (let i = 0; i < 14; i++)
      expect(
        (
          await page.request.post(`/api/admin/sites/${kit.id}/resources/${source}/records`, {
            headers: { origin },
            data: { title: `Film ${i}`, body: 'A long review.\n\n'.repeat(12), values: {} },
          })
        ).ok(),
      ).toBe(true);
    await page.goto(`/studio/sites/${kit.id}/preview/`);
    const edit = page.getByRole('button', { name: 'Edit Film 0', exact: true });
    await edit.scrollIntoViewIfNeeded();
    await edit.click();
    const dialog = page.getByRole('dialog', { name: 'Edit entry', exact: true });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Find a film', { exact: true })).toBeVisible();
    await expect(dialog.getByRole('combobox', { name: 'Look for', exact: true })).toHaveCount(0);
    const form = dialog.getByRole('form', { name: 'Record editor' });
    await form.getByRole('textbox', { name: 'Writing', exact: true }).fill('A revised film note.');
    await dialog.locator('.editor-body').evaluate((e) => (e.scrollTop = e.scrollHeight));
    for (const name of ['Close editor', 'Save entry', 'Cancel'])
      await expect(dialog.getByRole('button', { name, exact: true })).toBeInViewport();
    await form.getByRole('button', { name: 'Save entry', exact: true }).click();
    await expect(dialog).not.toBeVisible();
    await expect(
      page.getByRole('status').filter({ hasText: 'Private draft saved' }),
    ).toBeInViewport();
    await page.getByRole('button', { name: 'Edit draft', exact: true }).click();
    const path = `/api/admin/sites/${kit.id}/resources/${source}/drafts`;
    const saved = (await (await page.request.get(path)).json()).drafts[0];
    expect(
      (
        await page.request.put(path + '/' + saved.id, {
          headers: { origin },
          data: { revision: saved.revision, record: saved.record },
        })
      ).ok(),
    ).toBe(true);
    await dialog
      .getByRole('textbox', { name: 'Writing', exact: true })
      .fill('A concurrent local edit.');
    await dialog.getByRole('button', { name: 'Save entry', exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText(/changed|revision/i);
    await expect(dialog.getByRole('alert')).toBeInViewport();
    page.once('dialog', (d) => d.accept());
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.reload();
    await page.getByRole('button', { name: 'Publish now', exact: true }).click();
    await expect(page.getByRole('article', { name: 'Film 0', exact: true })).toContainText(
      'A revised film note.',
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Edit Film 0', exact: true }).click();
    await expect(
      dialog.getByRole('button', { name: 'Close editor', exact: true }),
    ).toBeInViewport();
    const bounds = await dialog.evaluate((e) => {
      const box = e.getBoundingClientRect();
      return {
        width: e.clientWidth,
        scroll: e.scrollWidth,
        outside: [...e.querySelectorAll('*')]
          .filter((n) => n.getBoundingClientRect().right > box.right + 1)
          .map((n) => ({
            tag: n.tagName,
            cls: n.className,
            width: n.getBoundingClientRect().width,
            text: n.textContent?.slice(0, 50),
          }))
          .slice(0, 12),
      };
    });
    expect(bounds.scroll <= bounds.width + 1, JSON.stringify(bounds)).toBe(true);
    await page.screenshot({ path: test.info().outputPath('entry-editor-mobile.png') });
    page.once('dialog', (d) => d.accept());
    await dialog.getByRole('button', { name: 'Close editor', exact: true }).click();
  } finally {
    await remove(page, kit.id);
  }
});
test('section settings keep save, cancel and close visible and preview remains available for unsaved layouts', async ({
  page,
}) => {
  const kit = await setup(page);
  try {
    await page.goto('/studio/sites');
    await page.getByRole('combobox', { name: 'Website', exact: true }).selectOption(kit.id);
    await openBuilderTools(page);
    await page.getByRole('button', { name: 'Appearance', exact: true }).click();
    await page.getByLabel('Website name', { exact: true }).fill('My unsaved website name');
    await page.getByText('Draft options', { exact: true }).click();
    await expect(
      page.getByRole('link', { name: 'Preview saved draft ↗', exact: true }),
    ).toBeVisible();
    await openBuilderTools(page);
    await page.getByRole('button', { name: 'Data & apps', exact: true }).click();
    await page.getByRole('button', { name: 'Configure data source', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Configure section', exact: true });
    await expect(dialog).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await dialog.locator('.editor-body').evaluate((e) => {
      e.scrollTop = e.scrollHeight;
    });
    for (const name of ['Close settings', 'Save data source', 'Cancel'])
      await expect(dialog.getByRole('button', { name, exact: true })).toBeInViewport();
    await dialog.getByRole('button', { name: 'Close settings', exact: true }).click();
    await expect(dialog).not.toBeVisible();
  } finally {
    await remove(page, kit.id);
  }
});
test('mixed blog embeds individual shared entries and offers home and page navigation without browser Back', async ({
  page,
}) => {
  test.setTimeout(90000);
  const kit = await setup(page, true);
  try {
    await page.goto(`/studio/sites/${kit.id}/preview/mixed-journal`);
    const film = kit.resources.find((r) => r.definition.lookup === 'film')!;
    const entries = await (
      await page.request.get(
        `/api/sites/${kit.id}/resources/${film.id}?record=${kit.site.pages.find((p) => p.path === '/film-note')!.blocks.find((b) => b.kind === 'records')!.settings.recordId}`,
      )
    ).json();
    const title = entries.records[0].title;
    await expect(page.getByRole('article', { name: title, exact: true })).toBeVisible();
    const first = page.getByRole('region', { name: 'A film from my week', exact: true });
    await first.getByRole('link', { name: 'A film from my week ↗', exact: true }).click();
    await expect(page).toHaveURL(/\/film-note$/);
    await expect(page.getByRole('article')).toHaveCount(1);
    await page.getByRole('button', { name: 'Edit ' + title, exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit entry', exact: true });
    await dialog
      .getByRole('textbox', { name: 'Writing', exact: true })
      .fill('Shared review edited from its own page.');
    await dialog.getByRole('button', { name: 'Save entry', exact: true }).click();
    await page
      .getByRole('navigation', { name: 'Preview navigation' })
      .getByRole('combobox', { name: 'Go to page', exact: true })
      .selectOption('/mixed-journal');
    await expect(page.getByRole('article', { name: title, exact: true })).toContainText(
      'Shared review edited from its own page.',
    );
    const nav = page.getByRole('navigation', { name: 'Preview navigation' });
    await nav.getByRole('link', { name: 'Website home', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Start with your personal space', exact: true }),
    ).toBeVisible();
    await nav.getByRole('link', { name: 'All examples', exact: true }).click();
    await expect(page).toHaveURL(/\/studio\/examples$/);
  } finally {
    await remove(page, kit.id);
  }
});

test('ranking has discoverable actions and a touch/keyboard alternative to the same two-stage placement', async ({
  browser,
}) => {
  const context = await browser.newContext({
      hasTouch: true,
      viewport: { width: 390, height: 844 },
    }),
    page = await context.newPage(),
    kit = await setup(page);
  try {
    await page.goto(`/studio/sites/${kit.id}/preview/`);
    await page.getByRole('button', { name: 'Rank entries', exact: true }).tap();
    const dialog = page.getByRole('dialog', { name: 'Relative ranking', exact: true });
    await expect(
      dialog.getByRole('button', { name: 'Save position and ratings', exact: true }),
    ).toBeVisible();
    await expect(
      dialog.getByRole('button', { name: 'Save position and ratings', exact: true }),
    ).toBeDisabled();
    await dialog.getByRole('button', { name: 'Close ranking', exact: true }).tap();
    const source = kit.resources[0].id;
    for (const title of ['First', 'Last', 'Middle'])
      expect(
        (
          await page.request.post(`/api/admin/sites/${kit.id}/resources/${source}/records`, {
            headers: { origin },
            data: { title, body: 'Review', values: {} },
          })
        ).ok(),
      ).toBe(true);
    await page.getByRole('button', { name: 'Rank entries', exact: true }).tap();
    for (const [title, position] of [
      ['First', 1],
      ['Last', 2],
      ['Middle', 2],
    ] as const) {
      await dialog.getByRole('button', { name: title + ' · Not ranked', exact: true }).tap();
      await dialog
        .getByRole('button', { name: `Place selected entry at position ${position}`, exact: true })
        .tap();
      await expect(dialog.getByRole('region', { name: 'Adjust placement' })).toBeVisible();
      if (title === 'Middle') {
        const card = dialog.getByRole('slider', { name: 'Relative closeness', exact: true });
        await card.focus();
        await card.press('Home');
        await card.press('Shift+ArrowDown');
        await card.press('Shift+ArrowDown');
        for (let i = 0; i < 4; i++) await card.press('ArrowDown');
        await expect(card).toHaveAttribute('aria-valuenow', '25');
        await dialog.locator('.ranking-body').evaluate((e) => (e.scrollTop = e.scrollHeight));
        await expect(
          dialog.getByRole('button', { name: 'Close ranking', exact: true }),
        ).toBeInViewport();
        await dialog.screenshot({ path: test.info().outputPath('ranking-placement-mobile.png') });
      }
      await dialog.getByRole('button', { name: 'Save position and ratings', exact: true }).tap();
      await expect(dialog.getByRole('status', { name: 'Ranking operation' })).toContainText(
        'recalculated',
      );
    }
    const data = await (
      await page.request.get(`/api/sites/${kit.id}/resources/${source}/ranking`)
    ).json();
    expect(data.ranked.map((r: { title: string }) => r.title)).toEqual(['First', 'Middle', 'Last']);
    expect(data.ranked[1].score).toBe(3.75);
    const bounds = await dialog.evaluate((e) => {
      const box = e.getBoundingClientRect();
      return {
        width: e.clientWidth,
        scroll: e.scrollWidth,
        outside: [...e.querySelectorAll('*')]
          .filter((n) => n.getBoundingClientRect().right > box.right + 1)
          .map((n) => ({
            tag: n.tagName,
            cls: n.className,
            width: n.getBoundingClientRect().width,
            text: n.textContent?.slice(0, 50),
          }))
          .slice(0, 12),
      };
    });
    expect(bounds.scroll <= bounds.width + 1, JSON.stringify(bounds)).toBe(true);
    await dialog.getByRole('button', { name: 'Middle · 3.75/5', exact: true }).first().tap();
    await dialog
      .getByRole('button', { name: 'Place selected entry at position 2', exact: true })
      .tap();
    expect(
      (
        await page.request.post(`/api/admin/sites/${kit.id}/resources/${source}/records`, {
          headers: { origin },
          data: { title: 'A concurrent new film', body: '', values: {} },
        })
      ).ok(),
    ).toBe(true);
    await dialog.locator('.ranking-body').evaluate((e) => {
      e.scrollTop = e.scrollHeight;
    });
    await dialog.getByRole('button', { name: 'Save position and ratings', exact: true }).tap();
    await expect(dialog.getByRole('alert')).toContainText('Reload the index');
    await expect(dialog.getByRole('alert')).toBeInViewport();
    await expect(
      dialog.getByRole('slider', { name: 'Relative closeness', exact: true }),
    ).toHaveAttribute('aria-valuenow', '50');
  } finally {
    await remove(page, kit.id);
    await context.close();
  }
});
