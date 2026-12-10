import { test, expect } from '@playwright/test';
import { blankSite, newBlock } from '../lib/site-builder';
import { ownerKey } from './support/config';
const origin = 'http://127.0.0.1:3000';
test('one publication review exposes section visibility and edits entry drafts without changing source permissions', async ({
  page,
  playwright,
}) => {
  test.setTimeout(90000);
  await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } });
  const id = 'review-' + crypto.randomUUID().slice(0, 8),
    site = blankSite(id, 'Review workspace');
  expect(
    (await page.request.post('/api/admin/sites', { headers: { origin }, data: site })).ok(),
  ).toBe(true);
  try {
    const source = await (
      await page.request.post(`/api/admin/sites/${id}/resources`, {
        headers: { origin },
        data: {
          name: 'Private notes',
          description: '',
          read: 'workspace',
          write: 'editors',
          scope: 'all',
          fields: [],
        },
      })
    ).json();
    const draft = await page.request.post(`/api/admin/sites/${id}/resources/${source.id}/drafts`, {
      headers: { origin },
      data: { record: { title: 'A captured thought', body: 'Words for later.', values: {} } },
    });
    expect(draft.ok(), await draft.text()).toBe(true);
    const palace = await page.request.put(`/api/sites/${id}/resources/${source.id}/palace`, {
      headers: { origin },
      data: {
        revision: 0,
        layout: {
          rooms: [{ id: 'hall', name: 'Hall', width: 10, depth: 10, style: 'gallery' }],
          doors: [],
          placements: {},
        },
      },
    });
    expect(palace.ok(), await palace.text()).toBe(true);
    site.pages[0].blocks = [{ ...newBlock('records'), settings: { resourceId: source.id } }];
    expect(
      (
        await page.request.put('/api/admin/sites/' + id, {
          headers: { origin },
          data: { revision: 1, definition: site },
        })
      ).ok(),
    ).toBe(true);
    await page.goto('/studio/sites?' + new URLSearchParams({ site: id, tool: 'review' }));
    await page.getByText('Content visibility and separate drafts', { exact: true }).click();
    const review = page.getByRole('region', { name: 'What visitors will see' });
    await expect(
      review.getByText('1 unpublished drafts you can edit', { exact: false }),
    ).toBeVisible();
    await expect(
      review.getByText('Private section: website publication will not make its entries public.', {
        exact: true,
      }),
    ).toBeVisible();
    page.once('dialog', (d) => d.accept());
    await review.getByRole('button', { name: 'Publish saved memory layout', exact: true }).click();
    await expect(
      review.getByText('Memory layout: saved and published layouts match.', { exact: false }),
    ).toBeVisible();
    await review
      .getByRole('button', { name: 'Review drafts in Private notes', exact: true })
      .click();
    await review.getByRole('button', { name: 'Edit draft', exact: true }).click();
    const form = page.getByRole('form', { name: 'Record editor' });
    await form
      .getByRole('textbox', { name: 'Writing', exact: true })
      .fill('Revised from the publication review.');
    await form.getByRole('button', { name: 'Save entry', exact: true }).click();
    await expect(
      review
        .getByText('Revised from the publication review.', { exact: true })
        .filter({ visible: true }),
    ).toBeVisible();
    await review.getByRole('button', { name: 'Copy to another format', exact: true }).click();
    const chooser = page.getByRole('dialog', { name: 'Choose a writing format', exact: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(
      chooser.getByRole('button', { name: 'Close format chooser', exact: true }),
    ).toBeVisible();
    await expect(
      chooser.getByRole('button', { name: 'Continue with this format', exact: true }),
    ).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('format-chooser-mobile.png') });
    await page.setViewportSize({ width: 1280, height: 720 });
    await chooser
      .getByRole('combobox', { name: 'New format', exact: true })
      .selectOption('music-review');
    await chooser.getByRole('button', { name: 'Continue with this format', exact: true }).click();
    const converted = page.getByRole('form', { name: 'Record editor', exact: true });
    await expect(converted.getByRole('textbox', { name: 'Writing', exact: true })).toHaveValue(
      'Revised from the publication review.',
    );
    await converted.getByRole('button', { name: 'Cancel', exact: true }).click();
    const afterCancel = await (await page.request.get('/api/admin/sites/' + id)).json();
    expect(afterCancel.draft.pages).toHaveLength(1);
    await review.getByRole('button', { name: 'Copy to another format', exact: true }).click();
    await chooser.getByRole('button', { name: 'Continue with this format', exact: true }).click();
    await converted.getByRole('textbox', { name: 'Artist', exact: true }).fill('Sample artist');
    await converted.getByRole('button', { name: 'Save entry', exact: true }).click();
    await expect(
      review.getByRole('link', { name: 'Open the new draft ↗', exact: true }),
    ).toBeVisible();
    await review.getByRole('button', { name: 'Publish now', exact: true }).click();
    await expect(review.getByText('1 saved entries', { exact: false })).toBeVisible();
    // The existing collaboration poll adopts newer saved layouts when there are no local edits.
    await expect(page.getByRole('button', { name: 'Publish website', exact: true })).toBeEnabled();
    await page
      .getByRole('button', { name: 'Publish website', exact: true })
      .waitFor({ state: 'visible' });
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Publish website', exact: true }).click();
    await expect(page.getByRole('status', { name: 'Site operation' })).toContainText(
      'Website saved and published',
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await review.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await page.screenshot({ path: test.info().outputPath('publication-review-mobile.png') });
    const anon = await playwright.request.newContext();
    try {
      expect((await anon.get(`${origin}/api/sites/${id}/resources/${source.id}`)).status()).toBe(
        401,
      );
    } finally {
      await anon.dispose();
    }
  } finally {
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
