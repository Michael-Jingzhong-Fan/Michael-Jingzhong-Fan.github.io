import { openBuilderTools } from './support/editor';
import { test, expect, type Page } from '@playwright/test';
import { ownerKey } from './support/config';
import { buildBlogKit } from '../lib/blog-kits';
const origin = 'http://127.0.0.1:3000';
test.use({ actionTimeout: 15000 });
async function login(page: Page) {
  expect(
    (
      await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } })
    ).ok(),
  ).toBe(true);
}
async function kit(page: Page, id: string, type: string) {
  await login(page);
  const k = buildBlogKit(id, 'My creative blog', type);
  const r = await page.request.post('/api/admin/site-kits', { headers: { origin }, data: k });
  expect(r.ok(), await r.text()).toBe(true);
  return k;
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
async function png(page: Page) {
  return Buffer.from(
    await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = c.height = 8;
      const g = c.getContext('2d')!;
      g.fillStyle = '#d8b09b';
      g.fillRect(0, 0, 8, 8);
      return c.toDataURL('image/png').split(',')[1];
    }),
    'base64',
  );
}
function wav() {
  const b = Buffer.alloc(44 + 80000);
  b.write('RIFF');
  b.writeUInt32LE(b.length - 8, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24);
  b.writeUInt32LE(16000, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(80000, 40);
  return b;
}
test('mixed personal blog is provisioned from the website UI with connected specialised pages', async ({
  page,
}) => {
  test.setTimeout(90000);
  const id = 'mixed-kit-' + Date.now();
  await login(page);
  try {
    await page.goto('/studio/sites');
    await openBuilderTools(page);
    await page.getByText('Create a separate website', { exact: true }).click();
    await page.getByLabel('New website ID', { exact: true }).fill(id);
    await page.getByLabel('New website name', { exact: true }).fill('My mixed blog');
    await page
      .getByRole('combobox', { name: 'Website template', exact: true })
      .selectOption('personal-blog');
    await page.getByRole('button', { name: 'Create website', exact: true }).click();
    await expect(page.getByRole('status', { name: 'Site operation' })).toHaveText(
      'New private website created.',
    );
    const sources = await (await page.request.get(`/api/admin/sites/${id}/resources`)).json();
    expect(sources.resources).toHaveLength(7);
    await page.goto(`/studio/sites/${id}/preview/`);
    await page
      .locator('.page-directory')
      .getByRole('link', { name: /^Recipes/ })
      .click();
    await expect(page).toHaveURL(/preview\/recipes$/);
    await page.getByRole('button', { name: 'Add entry', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Add ingredient', exact: true })).toBeVisible();
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.goto(`/studio/sites/${id}/preview/films`);
    await expect(page.getByRole('button', { name: 'Rank entries', exact: true })).toBeVisible();
  } finally {
    await cleanup(page, id);
  }
});
test('recipe authoring scales ingredients, keeps method timers and publishes only typed step images', async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  const id = 'recipe-kit-' + Date.now();
  const k = await kit(page, id, 'recipe-blog');
  try {
    await page.goto(`/studio/sites/${id}/preview/`);
    await page.getByRole('button', { name: 'Add entry', exact: true }).click();
    const form = page.getByRole('form', { name: 'Record editor' });
    await form.getByLabel('Title', { exact: true }).fill('Scaled bread');
    await form.getByLabel('Writing', { exact: true }).fill('A loaf worth sharing.');
    await form.getByRole('button', { name: 'Add ingredient', exact: true }).click();
    await form.getByRole('spinbutton', { name: 'Amount', exact: true }).fill('125');
    await form.getByRole('textbox', { name: 'Unit', exact: true }).fill('g');
    await form.getByRole('textbox', { name: 'Ingredient', exact: true }).fill('flour');
    await form.getByRole('button', { name: 'Add step', exact: true }).click();
    await form.getByRole('textbox', { name: 'Instruction', exact: true }).fill('Mix the dough');
    await form.getByRole('spinbutton', { name: 'Timer seconds', exact: true }).fill('1');
    await form.getByRole('button', { name: 'Add step', exact: true }).click();
    await form
      .getByRole('textbox', { name: 'Instruction', exact: true })
      .nth(1)
      .fill('Shape and bake');
    await form.getByRole('spinbutton', { name: 'Base servings', exact: true }).fill('2');
    await form
      .getByLabel('Step image', { exact: true })
      .first()
      .setInputFiles({ name: 'step.png', mimeType: 'image/png', buffer: await png(page) });
    await expect(form.locator('img.upload-preview')).toHaveCount(1);
    await form.getByRole('button', { name: 'Save entry', exact: true }).click();
    await page
      .locator('.entry-drafts')
      .getByRole('button', { name: 'Publish now', exact: true })
      .click();
    const recipe = page.getByRole('region', { name: 'Recipe: Scaled bread', exact: true });
    await expect(recipe).toBeVisible();
    await recipe.getByRole('spinbutton', { name: 'Servings', exact: true }).fill('6');
    await expect(recipe.getByText('375 g flour', { exact: true })).toBeVisible();
    await recipe.getByRole('checkbox').check();
    await expect(recipe.locator('.checked')).toHaveText('375 g flour');
    await recipe.getByRole('button', { name: 'Cook step by step', exact: true }).click();
    await recipe.getByRole('button', { name: 'Start timer', exact: true }).click();
    await expect(recipe.getByText('Timer finished', { exact: true })).toBeVisible();
    await recipe.getByRole('button', { name: 'Next step', exact: true }).click();
    await expect(recipe.getByText('Shape and bake', { exact: true })).toBeVisible();
    await expect(recipe.getByText('Mix the dough', { exact: true })).not.toBeVisible();
    const rows = await (
      await page.request.get(`/api/sites/${id}/resources/${k.resources[0].id}`)
    ).json();
    const image = rows.records[0].values.steps[0].imageUrl;
    const anon = await browser.newContext();
    try {
      expect((await anon.request.get(origin + image)).status()).toBe(404);
      expect(
        (
          await page.request.post(`/api/admin/sites/${id}/publish`, {
            headers: { origin },
            data: { revision: 1 },
          })
        ).ok(),
      ).toBe(true);
      expect((await anon.request.get(origin + image)).status()).toBe(200);
      await page.request.post(`/api/admin/sites/${id}/unpublish`, {
        headers: { origin },
        data: { revision: 1 },
      });
      expect((await anon.request.get(origin + image)).status()).toBe(404);
    } finally {
      await anon.close();
    }
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await page.screenshot({ path: test.info().outputPath('blog-mobile.png'), fullPage: false });
  } finally {
    await cleanup(page, id);
  }
});
for (const rankingKit of ['film-ranked', 'ranked-tiers', 'music-review']) {
  test(`${rankingKit} uses insertion neighbours and a draggable closeness control`, async ({
    page,
  }) => {
    test.setTimeout(90000);
    const id = 'rank-kit-' + Date.now();
    const k = await kit(page, id, rankingKit);
    try {
      const source = k.resources[0].id;
      for (const title of ['First', 'Last', 'Middle'])
        expect(
          (
            await page.request.post(`/api/admin/sites/${id}/resources/${source}/records`, {
              headers: { origin },
              data: { title, body: 'Review', values: {} },
            })
          ).ok(),
        ).toBe(true);
      await page.goto(`/studio/sites/${id}/preview/`);
      await page.getByRole('button', { name: 'Rank entries', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Relative ranking', exact: true });
      const gap = (position: number) =>
        dialog.getByRole('button', {
          name: `Place selected entry at position ${position}`,
          exact: true,
        });
      await dialog.getByRole('button', { name: 'First · Not ranked', exact: true }).dragTo(gap(1));
      await expect(dialog.getByRole('region', { name: 'Adjust placement' })).toBeVisible();
      await dialog.getByRole('button', { name: 'Save position and ratings', exact: true }).click();
      await expect(
        dialog.getByRole('button', { name: 'First · 2.5/5', exact: true }).first(),
      ).toBeVisible();
      await dialog.getByRole('button', { name: 'Last · Not ranked', exact: true }).dragTo(gap(2));
      await dialog.getByRole('button', { name: 'Save position and ratings', exact: true }).click();
      await expect(
        dialog.getByRole('button', { name: 'First · 5/5', exact: true }).first(),
      ).toBeVisible();
      await dialog.getByRole('button', { name: 'Middle · Not ranked', exact: true }).dragTo(gap(2));
      const closeness = dialog.getByRole('slider', { name: 'Relative closeness', exact: true });
      const box = await dialog.locator('.ranking-gap').boundingBox();
      expect(box).not.toBeNull();
      await closeness.hover();
      await page.mouse.down();
      await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 4, { steps: 8 });
      await page.mouse.up();
      await dialog.getByRole('button', { name: 'Save position and ratings', exact: true }).click();
      await expect(dialog.getByRole('status', { name: 'Ranking operation' })).toContainText(
        'recalculated',
      );
      await expect
        .poll(async () => {
          const data = await (
            await page.request.get(`/api/sites/${id}/resources/${source}/ranking`)
          ).json();
          return data.ranked[1]?.title;
        })
        .toBe('Middle');
      const data = await (
        await page.request.get(`/api/sites/${id}/resources/${source}/ranking`)
      ).json();
      expect(data.ranked[1].score).toBeGreaterThan(3.5);
      expect(data.ranked[1].score).toBeLessThan(4.1);
      await page.setViewportSize({ width: 390, height: 844 });
      expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      await dialog.screenshot({ path: test.info().outputPath('ranking-mobile.png') });
      await dialog.getByRole('button', { name: 'Close ranking', exact: true }).click();
      await page.reload();
      await expect(page.getByText(`${data.ranked[1].score}/5`, { exact: false })).toBeVisible();
      if (rankingKit === 'ranked-tiers') {
        await expect(
          page
            .locator('.record-lane[aria-label="A"]')
            .getByRole('heading', { name: 'Middle', exact: true }),
        ).toBeVisible();
        await expect(page.getByRole('combobox', { name: /^Move / })).toHaveCount(0);
      }
    } finally {
      await cleanup(page, id);
    }
  });
}
test('music timestamps seek uploaded audio, lyrics accept annotations and art stages remain ordered', async ({
  page,
}) => {
  test.setTimeout(120000);
  const id = 'creative-kit-' + Date.now();
  await kit(page, id, 'personal-blog');
  try {
    await page.goto(`/studio/sites/${id}/preview/music`);
    await page.getByRole('button', { name: 'Add entry', exact: true }).click();
    const form = page.getByRole('form', { name: 'Record editor' });
    await form.getByLabel('Title', { exact: true }).fill('A song');
    await form.getByLabel('Writing', { exact: true }).fill('A listening note.');
    await form.getByLabel('Lyrics (optional)', { exact: true }).fill('Words worth annotating');
    await form
      .getByLabel('Genius page (optional)', { exact: true })
      .fill('https://genius.com/Example-lyrics');
    await form
      .getByLabel('Audio', { exact: true })
      .setInputFiles({ name: 'track.wav', mimeType: 'audio/wav', buffer: wav() });
    await expect(form.getByText('Uploaded asset attached', { exact: true })).toBeVisible();
    await form.getByRole('button', { name: 'Save entry', exact: true }).click();
    await page
      .locator('.entry-drafts')
      .getByRole('button', { name: 'Publish now', exact: true })
      .click();
    await expect(
      page.getByRole('link', { name: 'Open lyrics and annotations on Genius ↗', exact: true }),
    ).toHaveAttribute('href', 'https://genius.com/Example-lyrics');
    await page.getByRole('button', { name: 'Details & activity', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Entry: A song', exact: true });
    await dialog.getByRole('textbox', { name: 'Comment', exact: true }).fill('Hear the transition');
    await dialog
      .getByRole('spinbutton', { name: 'Comment time in seconds', exact: true })
      .fill('1.2');
    await dialog.getByText('Annotate a passage', { exact: true }).click();
    await dialog
      .getByRole('textbox', { name: 'Quote from this entry', exact: true })
      .fill('worth annotating');
    await dialog.getByRole('button', { name: 'Post comment', exact: true }).click();
    await expect(dialog.getByText('Hear the transition', { exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'At 0:01', exact: true }).click();
    await expect
      .poll(() => dialog.locator('audio').evaluate((el) => (el as HTMLAudioElement).currentTime))
      .toBeGreaterThanOrEqual(1);
    await dialog.getByRole('button', { name: 'Close entry', exact: true }).click();
    await page.goto(`/studio/sites/${id}/preview/art`);
    await page.getByRole('button', { name: 'Add entry', exact: true }).click();
    await form.getByLabel('Title', { exact: true }).fill('From sketch to light');
    const image = await png(page);
    for (const caption of ['Sketch', 'Final']) {
      await form.getByRole('button', { name: 'Add stage', exact: true }).click();
      const index = caption === 'Sketch' ? 0 : 1;
      await form
        .getByRole('textbox', { name: 'Stage caption', exact: true })
        .nth(index)
        .fill(caption);
      await form
        .getByLabel('Stage image', { exact: true })
        .nth(index)
        .setInputFiles({ name: 'stage.png', mimeType: 'image/png', buffer: image });
      await expect(form.locator('img.upload-preview')).toHaveCount(index + 1);
    }
    await form.getByRole('button', { name: 'Save entry', exact: true }).click();
    await page
      .locator('.entry-drafts')
      .getByRole('button', { name: 'Publish now', exact: true })
      .click();
    const art = page.getByRole('figure', { name: 'Artwork stages', exact: true });
    await expect(art.getByRole('img', { name: 'Final', exact: true })).toBeVisible();
    await art.getByText('Explore the drawing process', { exact: true }).click();
    await art.getByRole('button', { name: 'Previous stage', exact: true }).click();
    await expect(art.getByRole('img', { name: 'Sketch', exact: true })).toBeVisible();
    await art.getByRole('slider', { name: 'Drawing stage', exact: true }).press('End');
    await expect(art.getByRole('img', { name: 'Final', exact: true })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await page.screenshot({ path: test.info().outputPath('blog-mobile.png'), fullPage: false });
  } finally {
    await cleanup(page, id);
  }
});
