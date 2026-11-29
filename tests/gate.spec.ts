import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const pass = 'test-only-browser-site-password',
  key = 'test-only-browser-publishing-key-with-32-characters';
const live = 'a'.repeat(40),
  candidate = 'b'.repeat(40);
let dir = '',
  base = '';
let fixture: ReturnType<typeof spawn>;
test.beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'gate-browser-'));
  await mkdir(join(dir, 'jobs'));
  await writeFile(
    join(dir, 'state.json'),
    JSON.stringify({
      version: 1,
      published: live,
      maintenance: false,
      branch: 'develop',
      releases: [
        {
          id: live,
          label: 'Published fixture',
          createdAt: new Date().toISOString(),
          schema: '1'.repeat(40),
          preview: false,
        },
        {
          id: candidate,
          label: 'Development fixture',
          createdAt: new Date().toISOString(),
          schema: '1'.repeat(40),
          preview: true,
        },
      ],
    }),
  );
  fixture = spawn(process.execPath, ['tests/fixtures/gate-browser.mjs', dir], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const lines = createInterface({ input: fixture.stdout! });
  let errors = '';
  fixture.stderr!.on('data', (chunk) => {
    errors += String(chunk);
  });
  const ready = await new Promise<string>((resolve, reject) => {
    lines.once('line', resolve);
    fixture.once('exit', (code) => reject(Error(`Gateway fixture exited ${code}: ${errors}`)));
  });
  base = JSON.parse(ready).base;
  lines.close();
});
test.afterAll(async () => {
  if (fixture && fixture.exitCode === null) {
    fixture.kill('SIGTERM');
    await new Promise<void>((resolve) => fixture.once('exit', () => resolve()));
  }
  if (dir) await rm(dir, { recursive: true, force: true });
});
test('private gate remembers browsers and requires separate developer unlock for previews and publication', async ({
  browser,
}) => {
  const first = await browser.newContext();
  const page = await first.newPage();
  await page.goto(base + '/journal?topic=memory');
  await expect(page).toHaveURL(/\/_access\/login/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('still taking shape');
  await page.getByLabel('Site password', { exact: true }).fill('wrong');
  await page.getByRole('button', { name: 'Enter the collection' }).click();
  await expect(page.getByRole('alert')).toContainText('not recognised');
  await page.getByLabel('Site password', { exact: true }).fill(pass);
  await page.getByRole('button', { name: 'Enter the collection' }).click();
  await expect(page).toHaveURL(base + '/journal?topic=memory');
  await expect(page.getByRole('heading')).toHaveText('Published website fixture');
  const cookie = (await first.cookies()).find((c) => c.name === 'ib-access')!;
  expect(cookie.httpOnly).toBe(true);
  expect(cookie.expires).toBeGreaterThan(Date.now() / 1000 + 29 * 86400);
  const remembered = await first.storageState();
  await first.close();
  const owner = await browser.newContext({
    storageState: remembered,
    viewport: { width: 390, height: 844 },
  });
  const p = await owner.newPage();
  await p.goto(base);
  await expect(p.getByRole('heading')).toHaveText('Published website fixture');
  await p.goto(base + '/_releases');
  await expect(p.getByRole('heading', { level: 1 })).toHaveText('Behind the scenes.');
  await p.getByLabel('Publishing key', { exact: true }).fill(key);
  await p.getByRole('button', { name: 'Open developer controls' }).click();
  await expect(p.getByRole('heading', { level: 1 })).toHaveText('Make room for what’s next.');
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await p.getByRole('button', { name: 'Preview in this browser', exact: true }).click();
  await expect(p.getByRole('heading')).toHaveText('Development website fixture');
  const visitor = await browser.newContext({ storageState: remembered });
  const other = await visitor.newPage();
  await other.goto(base);
  await expect(other.getByRole('heading')).toHaveText('Published website fixture');
  await visitor.close();
  await owner.clearCookies({ name: 'ib-developer' });
  await p.reload();
  await expect(p.getByRole('heading', { level: 1 })).toHaveText('Your test space is paused.');
  await p.getByRole('button', { name: 'Return to published version', exact: true }).click();
  await expect(p.getByRole('heading')).toHaveText('Published website fixture');
  await p.goto(base + '/_releases');
  await p.getByLabel('Publishing key', { exact: true }).fill(key);
  await p.getByRole('button', { name: 'Open developer controls' }).click();

  await p.goto(base + '/_releases');
  await p.getByRole('link', { name: 'Review publication', exact: true }).click();
  await p.getByRole('button', { name: 'Publish this release' }).click();
  expect(await readdir(join(dir, 'jobs'))).toHaveLength(0);
  await p
    .getByRole('checkbox', { name: 'I have tested this release and want to publish it.' })
    .check();
  await p.getByRole('button', { name: 'Publish this release' }).click();
  await expect(p.getByRole('heading', { name: 'Release job · queued' })).toBeVisible();
  const files = await readdir(join(dir, 'jobs'));
  expect(files).toHaveLength(1);
  expect(JSON.parse(await readFile(join(dir, 'jobs', files[0]), 'utf8')).release).toBe(candidate);
  await p.screenshot({ path: 'test-results/private-releases-mobile.png' });
  await p.getByRole('button', { name: 'Return to published version', exact: true }).click();
  await expect(p.getByRole('heading')).toHaveText('Published website fixture');
  await p.goto(base + '/_releases');
  await p.getByRole('button', { name: 'Sign out of this website', exact: true }).click();
  await expect(p).toHaveURL(base + '/_access/login');
  expect((await owner.cookies()).filter((c) => c.name.startsWith('ib-'))).toHaveLength(0);
  await owner.close();
});
