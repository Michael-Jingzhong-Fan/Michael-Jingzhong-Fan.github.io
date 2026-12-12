import { test, expect, type Page } from '@playwright/test';
import { ownerKey } from './support/config';
import { buildBlogKit } from '../lib/blog-kits';
const origin = 'http://127.0.0.1:3000';
async function make(page: Page, kit: string) {
  expect(
    (
      await page.request.post('/api/auth/login', { headers: { origin }, data: { key: ownerKey } })
    ).ok(),
  ).toBe(true);
  const id = 'authoring-' + crypto.randomUUID().slice(0, 8),
    built = buildBlogKit(id, 'Authoring test', kit);
  expect(
    (await page.request.post('/api/admin/site-kits', { headers: { origin }, data: built })).ok(),
  ).toBe(true);
  return { ...built, id };
}
async function remove(page: Page, id: string) {
  const response = await page.request.get('/api/admin/sites/' + id);
  if (response.ok()) {
    const site = await response.json();
    expect(
      (
        await page.request.delete(`/api/admin/sites/${id}?revision=${site.revision}`, {
          headers: { origin },
        })
      ).ok(),
    ).toBe(true);
  }
}
test('coding lookup creates editable Python/C++ notes and shared dictation inserts into controlled writing', async ({
  page,
}) => {
  test.setTimeout(90000);
  const kit = await make(page, 'coding-notebook');
  try {
    await page.addInitScript(() => {
      class Recorder {
        state = 'inactive';
        mimeType = 'audio/webm';
        ondataavailable: ((e: { data: Blob }) => void) | null = null;
        onstop: (() => void) | null = null;
        static isTypeSupported() {
          return true;
        }
        start() {
          this.state = 'recording';
        }
        stop() {
          this.state = 'inactive';
          this.ondataavailable?.({ data: new Blob(['test audio'], { type: this.mimeType }) });
          this.onstop?.();
        }
      }
      Object.defineProperty(window, 'MediaRecorder', { value: Recorder });
      Object.defineProperty(navigator, 'mediaDevices', {
        value: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) },
      });
    });
    await page.route('**/api/transcription', (route) =>
      route.fulfill({
        json:
          route.request().method() === 'GET'
            ? { available: true }
            : { text: 'Dictated reflection.' },
      }),
    );
    const candidate = {
      id: crypto.randomUUID(),
      title: 'Two Sum',
      summary: 'Public problem',
      author: 'LeetCode',
      catalog: {
        kind: 'problem',
        provider: 'leetcode',
        externalId: 'two-sum',
        url: 'https://leetcode.com/problems/two-sum/',
        credit: 'LeetCode',
        statement: 'Find a pair with a target sum.',
        difficulty: 'Easy',
        topics: ['Hash Table'],
        snippets: { python: 'def twoSum(nums, target):\n    pass', cpp: '// C++ starter' },
      },
    };
    await page.route('**/api/admin/catalogue/search', (r) =>
      r.fulfill({ json: { results: [candidate], cached: true, notice: 'Test catalogue' } }),
    );
    await page.goto(`/studio/sites/${kit.id}/preview`);
    await page.getByRole('button', { name: 'Add entry', exact: true }).click();
    const form = page.getByRole('form', { name: 'Record editor' });
    await form.getByLabel('Title or keywords').fill('Two Sum');
    await form.getByRole('button', { name: 'Search catalogue' }).click();
    await form.getByRole('button', { name: 'Use details', exact: true }).click();
    await expect(form.getByLabel('Title', { exact: true })).toHaveValue('Two Sum');
    await form.getByRole('button', { name: 'Keyboard shortcuts', exact: true }).click();
    const shortcuts = page.getByRole('dialog', { name: 'Keyboard shortcuts', exact: true });
    await shortcuts.getByRole('button', { name: 'Close shortcuts' }).press('ControlOrMeta+s');
    await expect(shortcuts).toBeVisible();
    await expect(form).toBeVisible();
    await shortcuts.getByRole('button', { name: 'Close shortcuts' }).press('Escape');
    await expect(shortcuts).toHaveCount(0);
    const difficulty = form.getByRole('combobox', { name: 'Difficulty', exact: true });
    await difficulty.selectOption('Hard');
    await difficulty.press('ControlOrMeta+z');
    await expect(difficulty).toHaveValue('Easy');
    await difficulty.press('ControlOrMeta+Shift+Z');
    await expect(difficulty).toHaveValue('Hard');
    await difficulty.selectOption('Easy');
    const completed = form.getByLabel('Completed on', { exact: true });
    await completed.fill('2026-12-04');
    await completed.press('ControlOrMeta+z');
    await expect(completed).toHaveValue('');
    await completed.press('ControlOrMeta+Shift+Z');
    await expect(completed).toHaveValue('2026-12-04');
    await completed.fill('');
    // Plain text inputs use the same reviewed dictation path as textareas and CodeMirror.
    await form.getByRole('textbox', { name: 'Title', exact: true }).fill('');
    await page.getByRole('button', { name: 'Dictate', exact: true }).click();
    await page.getByRole('button', { name: 'Record voice' }).click();
    await page.getByRole('button', { name: 'Stop recording' }).click();
    await page.getByRole('button', { name: 'Transcribe recording' }).click();
    await expect(page.getByLabel('Review transcript')).toHaveValue('Dictated reflection.');
    await page.getByLabel('Review transcript').press('ControlOrMeta+s');
    await expect(page.locator('[data-dictation-controls]').getByRole('alert')).toContainText(
      'Insert the transcript or close dictation',
    );
    await expect(form).toBeVisible();
    await page.getByLabel('Review transcript').press('ControlOrMeta+Enter');
    await expect(form.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue(
      'Dictated reflection.',
    );
    await form.getByRole('textbox', { name: 'Title', exact: true }).press('ControlOrMeta+z');
    await expect(form.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('');
    await form.getByRole('textbox', { name: 'Title', exact: true }).press('ControlOrMeta+Shift+Z');
    await expect(form.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue(
      'Dictated reflection.',
    );
    await form.getByRole('textbox', { name: 'Title', exact: true }).fill('Two Sum');
    await form.getByRole('textbox', { name: 'Writing', exact: true }).fill('My note: ');
    await page.getByRole('button', { name: 'Dictate', exact: true }).click();
    await page.getByRole('button', { name: 'Record voice' }).click();
    await page.getByRole('button', { name: 'Stop recording' }).click();
    await page.getByRole('button', { name: 'Transcribe recording' }).click();
    await expect(page.getByLabel('Review transcript')).toHaveValue('Dictated reflection.');
    await page.getByRole('button', { name: 'Insert transcript' }).click();
    await expect(form.getByRole('textbox', { name: 'Writing', exact: true })).toHaveValue(
      'My note: Dictated reflection.',
    );
    await form.getByRole('textbox', { name: 'Writing', exact: true }).press('ControlOrMeta+z');
    await expect(form.getByRole('textbox', { name: 'Writing', exact: true })).toHaveValue(
      'My note: ',
    );
    await form
      .getByRole('textbox', { name: 'Writing', exact: true })
      .press('ControlOrMeta+Shift+Z');
    await expect(form.getByRole('textbox', { name: 'Writing', exact: true })).toHaveValue(
      'My note: Dictated reflection.',
    );
    await form.getByText('Solution code', { exact: true }).click();
    await expect(form.getByRole('textbox', { name: 'Python solution', exact: true })).toContainText(
      'def twoSum',
    );
    await form.getByRole('tab', { name: 'C++ solution' }).click();
    await expect(form.getByRole('textbox', { name: 'C++ solution', exact: true })).toContainText(
      'C++ starter',
    );
    await form
      .getByRole('textbox', { name: 'C++ solution', exact: true })
      .fill('// My C++ solution');
    await page.getByRole('button', { name: 'Dictate', exact: true }).click();
    await page.getByRole('button', { name: 'Record voice' }).click();
    await page.getByRole('button', { name: 'Stop recording' }).click();
    await page.getByRole('button', { name: 'Transcribe recording' }).click();
    await expect(page.getByLabel('Review transcript')).toHaveValue('Dictated reflection.');
    await page.getByRole('button', { name: 'Insert transcript' }).click();
    await expect(form.getByRole('textbox', { name: 'C++ solution', exact: true })).toContainText(
      'Dictated reflection.',
    );
    const cppEditor = form
      .locator('.text-editor')
      .filter({ has: page.getByRole('textbox', { name: 'C++ solution', exact: true }) });
    await cppEditor.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(form.getByRole('textbox', { name: 'C++ solution', exact: true })).toBeFocused();
    await expect(form.getByRole('textbox', { name: 'C++ solution', exact: true })).toHaveText(
      '// My C++ solution',
    );
    await form
      .getByRole('textbox', { name: 'C++ solution', exact: true })
      .press('ControlOrMeta+Shift+Z');
    await expect(form.getByRole('textbox', { name: 'C++ solution', exact: true })).toContainText(
      'Dictated reflection.',
    );
    await form.getByRole('button', { name: 'Undo form edit', exact: true }).click();
    await expect(form.getByRole('textbox', { name: 'C++ solution', exact: true })).toHaveText(
      '// My C++ solution',
    );
    await form.getByRole('button', { name: 'Redo form edit', exact: true }).click();
    await expect(form.getByRole('textbox', { name: 'C++ solution', exact: true })).toContainText(
      'Dictated reflection.',
    );
    await form
      .getByRole('textbox', { name: 'C++ solution', exact: true })
      .press('ControlOrMeta+Enter');
    await expect(page.getByRole('article', { name: 'Two Sum', exact: true })).toContainText(
      'Dictated reflection.',
    );
    const response = await page.request.get(
        `/api/sites/${kit.id}/resources/${kit.resources[0].id}`,
      ),
      data = await response.json();
    expect(data.records[0].values['cpp-solution']).toContain('Dictated reflection.');
    expect(data.records[0].catalog.statement).toBe(candidate.catalog.statement);
    await page.goto(`/studio/sites/${kit.id}/preview/conventions`);
    await page.getByRole('button', { name: 'Add entry', exact: true }).click();
    await page.getByLabel('Title', { exact: true }).fill('Check boundary cases');
    await page
      .getByLabel('Writing', { exact: true })
      .fill('Empty arrays, duplicate values and overflow.');
    await page.getByRole('button', { name: 'Save entry', exact: true }).click();
    await expect(page.getByRole('article', { name: 'Check boundary cases' })).toBeVisible();
  } finally {
    await remove(page, kit.id);
  }
});
test('music artwork is cropped through the existing upload service and provider playback loads explicitly', async ({
  page,
}) => {
  const kit = await make(page, 'music-review');
  try {
    const upload = await page.request.post(
      `/api/admin/media?site=${kit.id}&resource=${kit.resources[0].id}`,
      {
        headers: { origin },
        multipart: {
          file: {
            name: 'pixel.png',
            mimeType: 'image/png',
            buffer: Buffer.from(
              await page.evaluate(() => {
                const canvas = document.createElement('canvas');
                canvas.width = 40;
                canvas.height = 60;
                const g = canvas.getContext('2d')!;
                g.fillStyle = '#d8b09b';
                g.fillRect(0, 0, 40, 60);
                return canvas.toDataURL('image/png').split(',')[1];
              }),
              'base64',
            ),
          },
        },
      },
    );
    expect(upload.ok()).toBe(true);
    const picture = await upload.json();
    const result = {
      id: crypto.randomUUID(),
      title: 'An evening track',
      summary: '',
      author: 'Artist',
      catalog: {
        kind: 'music',
        provider: 'web',
        externalId: 'sample',
        url: 'https://soundcloud.com/artist/track',
        credit: 'Test artist',
        artworkUrl: 'https://upload.wikimedia.org/test.png',
      },
    };
    await page.route('**/api/admin/catalogue/search', (r) =>
      r.fulfill({ json: { results: [result], cached: true, notice: '' } }),
    );
    await page.route('**/api/admin/catalogue/image', (r) => r.fulfill({ json: picture }));
    await page.route('https://upload.wikimedia.org/**', (r) => r.abort());
    await page.route('https://w.soundcloud.com/player/api.js', (r) =>
      r.fulfill({
        contentType: 'application/javascript',
        body: `window.SC={Widget:Object.assign(function(){return {bind(event,fn){if(event==='ready')setTimeout(()=>fn({}),20);if(event==='playProgress')setTimeout(()=>fn({currentPosition:12345}),30);},unbind(){},seekTo(ms){window.__lastSoundCloudSeek=ms;},play(){},pause(){}}},{Events:{READY:'ready',PLAY_PROGRESS:'playProgress'}})};`,
      }),
    );
    await page.route('https://w.soundcloud.com/player/?**', (r) =>
      r.fulfill({ contentType: 'text/html', body: '<p>Test audio provider</p>' }),
    );
    await page.goto(`/studio/sites/${kit.id}/preview`);
    await page.getByRole('button', { name: 'Add entry', exact: true }).click();
    await page.getByLabel('Title or keywords').fill('Evening');
    await page.getByRole('button', { name: 'Search catalogue' }).click();
    await page.getByRole('button', { name: 'Use details and crop artwork' }).click();
    const crop = page.getByRole('dialog', { name: 'Crop artwork' });
    await expect(crop).toBeVisible();
    await crop.getByLabel('Image format').selectOption('square');
    await crop.getByRole('button', { name: 'Use cropped image' }).click();
    await expect(crop).toHaveCount(0, { timeout: 15000 });
    await page.getByText('Music playback and lyrics', { exact: true }).click();
    await page.getByLabel('SoundCloud track URL').fill('https://soundcloud.com/artist/track');
    await page.getByRole('button', { name: 'Use SoundCloud track' }).click();
    await page.getByRole('button', { name: 'Save entry', exact: true }).click();
    await page
      .locator('.entry-drafts')
      .getByRole('button', { name: 'Publish now', exact: true })
      .click();
    const entry = page.getByRole('article', { name: 'An evening track' });
    await expect(entry).toBeVisible();
    await expect(entry.getByRole('button', { name: 'Load SoundCloud player' })).toBeVisible();
    await expect(entry.locator('iframe')).toHaveCount(0);
    const data = await (
      await page.request.get(`/api/sites/${kit.id}/resources/${kit.resources[0].id}`)
    ).json();
    expect(data.records[0].values.cover).toMatch(/^\/api\/media\//);
    expect(data.records[0].catalog.playback.kind).toBe('soundcloud');
    await entry.getByRole('button', { name: 'Details & activity' }).click();
    const activity = page.getByRole('dialog', { name: 'Entry: An evening track' });
    await activity.getByRole('button', { name: 'Load SoundCloud player' }).click();
    await expect(activity.locator('iframe')).toHaveCount(1);
    await expect
      .poll(async () => {
        await activity.getByRole('button', { name: 'Use current playback time' }).click();
        return activity.getByLabel('Comment time in seconds').inputValue();
      })
      .toBe('12.345');
    await activity.getByLabel('Comment', { exact: true }).fill('At this moment');
    await activity.getByRole('button', { name: 'Post comment', exact: true }).click();
    await activity.getByRole('button', { name: 'At 0:12', exact: true }).click();
    await expect
      .poll(() =>
        page.evaluate(
          () => (window as unknown as { __lastSoundCloudSeek: number }).__lastSoundCloudSeek,
        ),
      )
      .toBe(12345);
    await activity.getByRole('button', { name: 'Close entry', exact: true }).click();
  } finally {
    await remove(page, kit.id);
  }
});
test('private group conversation UI sends persistent messages and removes their body', async ({
  page,
  browser,
}) => {
  const kit = await make(page, 'social-space');
  let uid = '';
  const other = await browser.newContext({ baseURL: origin });
  try {
    const invite = await (
      await page.request.post('/api/admin/team/invites', {
        headers: { origin },
        data: { role: 'viewer' },
      })
    ).json();
    const username = 'room-' + crypto.randomUUID().slice(0, 8);
    expect(
      (
        await other.request.post('/api/accounts/join', {
          headers: { origin },
          data: {
            invite: invite.invite,
            username,
            displayName: username,
            password: 'test-browser-conversation-password',
          },
        })
      ).ok(),
    ).toBe(true);
    uid = (await (await other.request.get('/api/accounts/me')).json()).id;
    expect(
      (
        await page.request.put(`/api/admin/sites/${kit.id}/sharing`, {
          headers: { origin },
          data: { username, role: 'viewer' },
        })
      ).ok(),
    ).toBe(true);
    await page.goto(`/studio/sites/${kit.id}/preview/messages`);
    await page.getByRole('button', { name: 'New conversation' }).click();
    await page.getByLabel('Conversation name').fill('My test room');
    await page.getByLabel(username, { exact: true }).check();
    await page.getByRole('button', { name: 'Create private conversation' }).click();
    await expect(page.getByRole('heading', { name: 'My test room' })).toBeVisible();
    await page.getByLabel('Message', { exact: true }).fill('A private hello');
    await page.getByRole('button', { name: 'Send message', exact: true }).click();
    await expect(page.getByText('A private hello', { exact: true })).toBeVisible();
    const recipient = await other.newPage();
    await recipient.goto(`/studio/sites/${kit.id}/preview/messages`);
    await recipient.getByRole('button', { name: /My test room/ }).click();
    await expect(recipient.getByText('A private hello', { exact: true })).toBeVisible();
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Remove message' }).click();
    await expect(page.getByText('Message removed', { exact: true })).toBeVisible();
    await page.getByLabel('Message', { exact: true }).fill('An unsent thought');
    page.once('dialog', (d) => d.dismiss());
    await page.getByRole('button', { name: 'New conversation', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toHaveValue(
      'An unsent thought',
    );
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'New conversation', exact: true }).click();
    await expect(page.getByLabel('Conversation name', { exact: true })).toBeVisible();
  } finally {
    if (uid)
      await page.request.post('/api/admin/team/' + uid, {
        headers: { origin },
        data: { role: 'viewer', active: false },
      });
    await other.close();
    await remove(page, kit.id);
  }
});
