import { openBuilderTools } from './support/editor';
import { test, expect, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { ownerKey } from './support/config';
import { blankSite } from '../lib/site-builder';

const origin = 'http://127.0.0.1:3000';
let cleanupSite = '',
  cleanupSuffix = '';
test.afterEach(async ({ request }) => {
  await request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } });
  const team = await request.get('/api/admin/team');
  if (team.ok())
    for (const a of (await team.json()).accounts)
      if (cleanupSuffix && a.username.endsWith('-' + cleanupSuffix))
        await request.post('/api/admin/team/' + a.id, {
          headers: { origin },
          data: { role: 'viewer', active: false },
        });
  if (cleanupSite) {
    const r = await request.get('/api/admin/sites/' + cleanupSite);
    if (r.ok())
      await request.delete(
        `/api/admin/sites/${cleanupSite}?revision=${(await r.json()).revision}`,
        { headers: { origin } },
      );
  }
});
async function invited(owner: APIRequestContext, browser: Browser, username: string, role: string) {
  const r = await owner.post('/api/admin/team/invites', { headers: { origin }, data: { role } });
  expect(r.ok()).toBe(true);
  const invitation = await r.json();
  const context = await browser.newContext(),
    page = await context.newPage();
  await page.goto(invitation.url);
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Display name', { exact: true }).fill(username);
  await page.getByLabel('Password', { exact: true }).fill('collaborator-browser-password');
  await page.getByRole('button', { name: 'Create invited account', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Signed in');
  const profile = await (await page.request.get('/api/accounts/me')).json();
  return { context, page, id: profile.id };
}
async function select(page: Page, id: string) {
  await page.goto('/studio/sites');
  await page.getByRole('combobox', { name: 'Website', exact: true }).selectOption(id);
  await openBuilderTools(page);
  await page.getByRole('button', { name: 'Appearance', exact: true }).click();
  await openBuilderTools(page);
  await page.getByText('Sharing & collaboration', { exact: true }).click();
}
test('invited accounts co-edit separate fields live, retain overlapping edits, and viewers cannot publish', async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  const suffix = Date.now(),
    id = 'shared-' + suffix;
  cleanupSite = id;
  cleanupSuffix = String(suffix);
  await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } });
  expect(
    (
      await page.request.post('/api/admin/sites', {
        headers: { origin },
        data: blankSite(id, 'Shared room'),
      })
    ).ok(),
  ).toBe(true);
  const editor = await invited(page.request, browser, 'writer-' + suffix, 'editor');
  let viewer: Awaited<ReturnType<typeof invited>> | undefined;
  try {
    await select(page, id);
    await select(editor.page, id);
    await expect(editor.page.getByText('Workspace role: editor', { exact: true })).toBeVisible();
    await editor.page.getByRole('button', { name: 'Review & publish', exact: true }).click();
    await expect(
      editor.page.getByRole('button', { name: 'Publish website', exact: true }),
    ).toBeDisabled();
    await editor.page.getByRole('button', { name: 'Layout', exact: true }).click();
    await openBuilderTools(editor.page);
    await editor.page.getByRole('button', { name: 'Appearance', exact: true }).click();
    await page.getByLabel('Live shared drafts', { exact: true }).check();
    await page.getByLabel('Website name', { exact: true }).fill('Owner live edit');
    await editor.page
      .getByRole('textbox', { name: 'Footer text', exact: true })
      .fill('Editor live contribution');
    await expect
      .poll(
        async () => {
          const r = await page.request.get('/api/admin/sites/' + id);
          const d = (await r.json()).draft;
          return [d.name, d.footer];
        },
        { timeout: 15000 },
      )
      .toEqual(['Owner live edit', 'Editor live contribution']);
    await page.bringToFront();
    await expect(page.getByRole('textbox', { name: 'Footer text', exact: true })).toHaveValue(
      'Editor live contribution',
      { timeout: 10000 },
    );
    await editor.page.bringToFront();
    await expect(editor.page.getByLabel('Website name', { exact: true })).toHaveValue(
      'Owner live edit',
      { timeout: 10000 },
    );
    expect((await page.request.get('/api/sites/' + id)).status()).toBe(404);
    await page.getByLabel('Website name', { exact: true }).fill('Owner overlapping change');
    await editor.page.getByLabel('Website name', { exact: true }).fill('Editor overlapping change');
    await expect
      .poll(
        async () =>
          [
            ...(await page.getByRole('alert').allTextContents()),
            ...(await editor.page.getByRole('alert').allTextContents()),
          ].join(' '),
        { timeout: 15000 },
      )
      .toContain('collaborator changed');
    const ownerError = (await page.getByRole('alert').allTextContents()).join(' ');
    const loser = ownerError.includes('collaborator changed') ? page : editor.page;
    await expect(loser.getByLabel('Website name', { exact: true })).toHaveValue(
      loser === page ? 'Owner overlapping change' : 'Editor overlapping change',
    );
    await expect(loser.getByLabel('Live shared drafts', { exact: true })).not.toBeChecked();
    viewer = await invited(page.request, browser, 'reader-' + suffix, 'viewer');
    await select(viewer.page, id);
    await expect(viewer.page.getByLabel('Website name', { exact: true })).toBeDisabled();
    await viewer.page.getByRole('button', { name: 'Review & publish', exact: true }).click();
    await expect(
      viewer.page.getByRole('button', { name: 'Publish website', exact: true }),
    ).toBeDisabled();
    await viewer.page.getByRole('button', { name: 'Layout', exact: true }).click();
    await expect(
      viewer.page.getByRole('button', { name: 'Edit page layout →', exact: true }),
    ).toBeDisabled();
    await openBuilderTools(viewer.page);
    await viewer.page.getByRole('button', { name: 'Appearance', exact: true }).click();
    const privateInbox = await editor.page.request.get('/api/admin/integrations/events');
    expect(privateInbox.status()).toBe(403);
    const author = await page.request.get(`/api/admin/sites/${id}/versions`);
    expect(JSON.stringify(await author.json())).toContain('writer-' + suffix);
  } finally {
    await editor.context.close();
    if (viewer) await viewer.context.close();
  }
});
