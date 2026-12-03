import { test, expect } from '@playwright/test';
import { ownerKey } from './support/config';
import { buildBlogKit } from '../lib/blog-kits';
const origin = 'http://127.0.0.1:3000';
test('lyric annotations persist exact context, highlight inline and follow revised lyrics', async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } });
  const id = 'lyric-anchor-' + crypto.randomUUID().slice(0, 8),
    kit = buildBlogKit(id, 'Song notebook', 'music-review');
  const created = await page.request.post('/api/admin/site-kits', {
    headers: { origin },
    data: kit,
  });
  expect(created.ok(), await created.text()).toBe(true);
  const resource = kit.resources[0].id,
    recordPath = `/api/admin/sites/${id}/resources/${resource}/records`;
  const lyrics = 'Opening line\nA memorable verse\nClosing line';
  const response = await page.request.post(recordPath, {
    headers: { origin },
    data: { title: 'A song', body: 'Listening notes', values: { lyrics } },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const record = await response.json();
  try {
    await page.goto(`/studio/sites/${id}/preview`);
    await page.getByRole('button', { name: 'Details & activity', exact: true }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Entry: A song' });
    await dialog.getByText('Song lyrics', { exact: true }).click();
    const passage = dialog.locator('p.activity-writing').filter({ hasText: 'A memorable verse' });
    await passage.evaluate((el) => {
      const text = el.querySelector('span')!.firstChild!;
      const range = document.createRange();
      range.setStart(text, 13);
      range.setEnd(text, 30);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
    });
    await dialog.getByRole('button', { name: 'Annotate selected lyrics', exact: true }).click();
    await dialog
      .getByRole('textbox', { name: 'Comment', exact: true })
      .fill('Why this verse matters');
    await dialog.getByRole('button', { name: 'Post comment', exact: true }).click();
    await expect(dialog.locator('mark')).toHaveText('A memorable verse');
    const activity = await (
      await page.request.get(`/api/sites/${id}/resources/${resource}/records/${record.id}/activity`)
    ).json();
    expect(activity.comments[0].anchor.source).toBe('lyrics');
    const changed = await page.request.put(recordPath + '/' + record.id, {
      headers: { origin },
      data: {
        record: {
          title: record.title,
          body: record.body,
          values: { ...record.values, lyrics: 'New introduction\n' + lyrics },
        },
        revision: record.revision,
      },
    });
    expect(changed.ok(), await changed.text()).toBe(true);
    await page.reload();
    await page.getByRole('button', { name: 'Details & activity', exact: true }).first().click();
    await dialog.getByText('Song lyrics', { exact: true }).click();
    await expect(dialog.locator('mark')).toHaveText('A memorable verse');
    await expect(dialog.getByText('Why this verse matters', { exact: true })).toBeVisible();
  } finally {
    const current = await (await page.request.get('/api/admin/sites/' + id)).json();
    await page.request.delete(`/api/admin/sites/${id}?revision=${current.revision}`, {
      headers: { origin },
    });
  }
});
