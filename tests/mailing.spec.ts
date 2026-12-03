import { rememberContentView, saveDesignedPage } from './support/editor';
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { ownerKey } from './support/config';
import { blankSite, newBlock } from '../lib/site-builder';
test.beforeEach(async ({ page }) => rememberContentView(page));
const origin = 'http://127.0.0.1:3000';
// This reads only a test-created fixture's local queue, never exposes tokens through an app API.
function queuedLink(site: string, kind: 'confirm' | 'campaign', action: 'confirm' | 'unsubscribe') {
  if (!/^mail-ui-[a-f0-9]+$/.test(site))
    throw Error('Only disposable mailing fixtures can be inspected');
  const sql = `SELECT o.body FROM mailing_outbox o JOIN mailing_subscribers s ON s.id=o.subscriber_id JOIN mailing_lists l ON l.id=s.list_id WHERE l.site_id='${site}' AND s.email='reader@example.test' AND o.kind='${kind}' ORDER BY o.created_at DESC LIMIT 1`;
  const body = execFileSync(
    'docker',
    [
      'exec',
      process.env.E2E_DB_CONTAINER || 'in-between-db-1',
      'psql',
      '-U',
      'inbetween',
      '-d',
      'inbetween',
      '-tAc',
      sql,
    ],
    { encoding: 'utf8' },
  );
  const token = body.match(new RegExp(`/studio/mailing/${action}#token=([a-f0-9]{64})`))?.[1];
  if (!token) throw Error('Fixture action link was not queued');
  return `/studio/mailing/${action}#token=${token}`;
}
test('canvas mailing list, double opt-in, reviewed email and unsubscribe work through the real API without sending email', async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  expect(
    (
      await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } })
    ).ok(),
  ).toBe(true);
  const statusResponse = await page.request.get('/api/admin/sites/main/mailing-lists');
  expect(statusResponse.ok()).toBe(true);
  const status = await statusResponse.json();
  test.skip(
    !status.configured,
    'Enable the local test mailer with MAIL_DELIVERY_ENABLED=false for this flow.',
  );
  const id = 'mail-ui-' + crypto.randomUUID().slice(0, 8),
    site = blankSite(id, 'Mailing example');
  site.pages[0].blocks = [newBlock('mailing-list')];
  expect(
    (await page.request.post('/api/admin/sites', { headers: { origin }, data: site })).ok(),
  ).toBe(true);
  const reader = await browser.newContext({ baseURL: origin }),
    visitor = await reader.newPage();
  try {
    await page.goto('/studio/sites?site=' + id);
    await page.getByRole('button', { name: 'Open visual page canvas', exact: true }).click();
    await page
      .frameLocator('iframe')
      .getByRole('heading', { name: 'Keep in touch', exact: true })
      .click({ force: true });
    const inspector = page.getByRole('complementary', { name: 'Design inspector' });
    await inspector.getByText('Create a mailing list', { exact: true }).click();
    await inspector
      .getByRole('textbox', { name: 'List name', exact: true })
      .fill('Personal updates');
    const [created] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().endsWith(`/api/admin/sites/${id}/mailing-lists`) &&
          r.request().method() === 'POST',
      ),
      inspector.getByRole('button', { name: 'Create and connect list', exact: true }).click(),
    ]);
    expect(created.ok()).toBe(true);
    const list = await created.json();
    await expect(
      inspector.getByRole('combobox', { name: 'Mailing list', exact: true }),
    ).toHaveValue(list.id);
    await saveDesignedPage(page);
    await expect(page.getByRole('status', { name: 'Site operation' })).toContainText(
      'saved privately',
    );
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Publish website', exact: true }).click();
    await expect(page.getByRole('status', { name: 'Site operation' })).toContainText(
      'Site published',
    );
    const ready = await (
      await page.request.get(`/api/admin/sites/${id}/mailing-lists/${list.id}`)
    ).json();
    expect(ready.deliveryEnabled).toBe(false);
    await visitor.goto('/sites/' + id);
    await visitor
      .getByRole('textbox', { name: 'Email address', exact: true })
      .fill('reader@example.test');
    await visitor.getByRole('checkbox', { name: /I agree to receive/ }).check();
    await visitor.getByRole('button', { name: 'Subscribe', exact: true }).click();
    await expect(visitor.getByRole('status')).toContainText('confirmation');
    await page.goto(`/studio/mailing?site=${id}&list=${list.id}`);
    await expect(
      page.getByText('0 confirmed · 1 awaiting confirmation · 1 total', { exact: true }),
    ).toBeVisible();
    await visitor.goto(queuedLink(id, 'confirm', 'confirm'));
    await visitor.getByRole('button', { name: 'Confirm subscription', exact: true }).click();
    await expect(visitor.getByRole('status')).toContainText('confirmed');
    await page.getByRole('button', { name: 'Refresh mailing list', exact: true }).click();
    await expect(
      page.getByText('1 confirmed · 0 awaiting confirmation · 1 total', { exact: true }),
    ).toBeVisible();
    const report = await (
      await page.request.get(`/api/admin/sites/${id}/mailing-lists/${list.id}`)
    ).json();
    expect(report.deliveryEnabled).toBe(false);
    await page.getByRole('textbox', { name: 'Subject', exact: true }).fill('A small update');
    await page
      .getByRole('textbox', { name: 'Email message', exact: true })
      .fill('A real queued message, with delivery paused.');
    await page.getByRole('button', { name: 'Review email', exact: true }).click();
    const review = page.getByRole('region', { name: 'Email review' });
    await expect(review).toContainText('1 confirmed subscribers');
    await review.getByRole('button', { name: 'Queue email', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Email queued');
    await visitor.goto(queuedLink(id, 'campaign', 'unsubscribe'));
    await visitor.getByRole('button', { name: 'Unsubscribe', exact: true }).click();
    await expect(visitor.getByRole('status')).toContainText('unsubscribed');
    await page.getByRole('button', { name: 'Refresh mailing list', exact: true }).click();
    await expect(
      page.getByText('0 confirmed · 0 awaiting confirmation · 1 total', { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/1 skipped\/cancelled/)).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await page.screenshot({ path: test.info().outputPath('mailing-manager-mobile.png') });
  } finally {
    await reader.close();
    const r = await page.request.get('/api/admin/sites/' + id);
    if (r.ok()) {
      const revision = (await r.json()).revision;
      await page.request.post(`/api/admin/sites/${id}/unpublish`, {
        headers: { origin },
        data: { revision },
      });
      await page.request.delete(`/api/admin/sites/${id}?revision=${revision}`, {
        headers: { origin },
      });
    }
  }
});
