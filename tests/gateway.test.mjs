import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, writeFile, readFile, mkdir, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGate } from '../gateway/server.mjs';
import {
  hashPassword,
  verifyPassword,
  validHash,
  sign,
  verify,
  localPath,
} from '../gateway/security.mjs';
const password = 'test-only-private-site-password',
  adminKey = 'test-key',
  secret = 'test-only-cookie-signing-secret-at-least-32-characters';
const published = 'a'.repeat(40),
  preview = 'b'.repeat(40),
  origin = 'https://private.example';
async function listen(server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return 'http://127.0.0.1:' + server.address().port;
}
async function fixture(options = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'private-gate-'));
  await mkdir(join(dir, 'jobs'));
  const s = {
    version: 1,
    published,
    branch: 'develop',
    maintenance: false,
    releases: [
      {
        id: published,
        label: 'Published',
        schema: '1'.repeat(40),
        createdAt: new Date().toISOString(),
        preview: false,
      },
      {
        id: preview,
        label: 'Candidate',
        schema: '1'.repeat(40),
        createdAt: new Date().toISOString(),
        preview: true,
      },
    ],
  };
  const save = () => writeFile(join(dir, 'state.json'), JSON.stringify(s));
  await save();
  const calls = [];
  function upstream(label) {
    return http.createServer((req, res) => {
      calls.push({ label, url: req.url, cookie: req.headers.cookie });
      res.writeHead(200, {
        'Content-Type': 'text/plain',
        'Set-Cookie': 'studio=test; HttpOnly; Path=/',
        'Cache-Control': 'public,max-age=86400',
        'X-Version': label,
      });
      res.end('private unfinished content ' + label);
    });
  }
  const a = upstream('published'),
    b = upstream('preview');
  const aUrl = await listen(a),
    bUrl = await listen(b);
  const hash = await hashPassword(password);
  const server = createGate({
    origin,
    ...options,
    passwordHash: hash,
    secret,
    adminKey,
    integrationKey: 'test-only-integration-bearer',
    upstream: aUrl,
    stateDir: dir,
    previewOrigin: () => bUrl,
  });
  const url = await listen(server);
  const request = (
    path,
    { method = 'GET', body, cookie, requestOrigin = origin, headers = {} } = {},
  ) =>
    fetch(url + path, {
      method,
      headers: {
        ...headers,
        ...(cookie ? { cookie } : {}),
        ...(method === 'POST'
          ? { 'content-type': 'application/x-www-form-urlencoded', origin: requestOrigin }
          : {}),
      },
      body: body ? new URLSearchParams(body) : undefined,
      redirect: 'manual',
    });
  async function login(developer = false, cookie) {
    const r = await request(developer ? '/_releases/login' : '/_access/login', {
      method: 'POST',
      cookie,
      body: {
        password: developer ? adminKey : password,
        remember: 'yes',
        next: developer ? '/_releases' : '/',
      },
    });
    assert.equal(r.status, 303);
    return r.headers.get('set-cookie').split(';')[0];
  }
  async function close() {
    for (const x of [server, a, b]) {
      x.closeAllConnections();
      await new Promise((resolve) => x.close(resolve));
    }
    await rm(dir, { recursive: true, force: true });
  }
  return { dir, s, save, calls, request, login, close, url, hash };
}
test('password hashing, cookie scopes, tampering, expiry and rotation fail closed', async () => {
  const hash = await hashPassword(password);
  assert.ok(validHash(hash));
  assert.equal(await verifyPassword(password, hash), true);
  assert.equal(await verifyPassword('wrong', hash), false);
  assert.equal(await verifyPassword(password, 'bad'), false);
  const token = sign(secret, 'site', hash, {}, 100, 1000000);
  assert.ok(verify(secret, 'site', hash, token, 1001000));
  assert.equal(verify(secret, 'developer', hash, token, 1001000), null);
  assert.equal(verify(secret, 'site', 'rotated-password-hash', token, 1001000), null);
  assert.equal(verify('rotated-key', 'site', hash, token, 1001000), null);
  assert.equal(verify(secret, 'site', hash, token, 1100000), null);
  assert.equal(verify(secret, 'site', hash, token + 'bad', 1001000), null);
  for (const raw of ['//evil.test', 'https://evil.test', '/\\evil.test', '/a\nb'])
    assert.equal(localPath(raw), '/');
  assert.throws(() => createGate({ origin, passwordHash: hash, secret: 'bad', adminKey }));
});
test('anonymous requests cannot reach pages, photos, feeds, APIs, worker or app bundles', async () => {
  const f = await fixture();
  try {
    for (const path of [
      '/',
      '/journal',
      '/memories/private',
      '/feed.xml',
      '/sitemap.xml',
      '/sw.js',
      '/opengraph-image',
      '/api/entries',
      '/api/media/123',
      '/_next/static/test.js',
    ]) {
      const r = await f.request(path);
      assert.ok([303, 401].includes(r.status), path);
      assert.ok(!(await r.text()).includes('private unfinished content'));
      assert.equal(r.headers.get('cache-control'), 'private, no-store');
    }
    assert.equal(f.calls.length, 0);
    assert.equal((await f.request('/_access/login')).status, 200);
    assert.deepEqual(await (await f.request('/_access/ready')).json(), { status: 'gate-ready' });
    const bad = await f.request('/_access/login', {
      method: 'POST',
      requestOrigin: 'https://evil.test',
      body: { password },
    });
    assert.equal(bad.status, 403);
    const good = await f.request('/_access/login', {
      method: 'POST',
      body: { password, remember: 'yes', next: '//evil.test' },
    });
    assert.equal(good.headers.get('location'), '/');
    const c = good.headers.get('set-cookie');
    assert.match(c, /__Host-ib-access=/);
    assert.match(c, /HttpOnly/);
    assert.match(c, /Secure/);
    assert.match(c, /SameSite=Lax/);
    assert.match(c, /Max-Age=2592000/);
  } finally {
    await f.close();
  }
});
test('remembered access proxies content without caching and keeps gateway cookies out of the app', async () => {
  const f = await fixture();
  try {
    const site = await f.login();
    let r = await f.request('/journal?topic=memory', { cookie: site + '; studio=test' });
    assert.equal(r.status, 200);
    assert.equal(await r.text(), 'private unfinished content published');
    assert.equal(r.headers.get('cache-control'), 'private, no-store');
    assert.equal(r.headers.get('set-cookie'), 'studio=test; HttpOnly; Path=/');
    assert.equal(f.calls.at(-1).cookie, 'studio=test');
    r = await f.request('/_access/logout', { method: 'POST', cookie: site, body: {} });
    assert.equal(r.status, 303);
    assert.match(r.headers.get('set-cookie'), /Max-Age=0/);
    assert.equal(
      (await f.request('/api/entries', { cookie: site.slice(0, -4) + 'fake' })).status,
      401,
    );
  } finally {
    await f.close();
  }
});
test('preview routing requires both site and developer sessions; ordinary browsers stay published', async () => {
  const f = await fixture();
  try {
    const site = await f.login(),
      dev = await f.login(true, site),
      both = site + '; ' + dev;
    assert.equal(
      (
        await f.request('/_releases/select', {
          method: 'POST',
          cookie: site,
          body: { release: preview },
        })
      ).status,
      403,
    );
    let r = await f.request('/_releases/select', {
      method: 'POST',
      cookie: both,
      body: { release: preview },
    });
    assert.equal(r.status, 303);
    const selected = r.headers.get('set-cookie').split(';')[0];
    r = await f.request('/', { cookie: both + '; ' + selected });
    assert.equal(await r.text(), 'private unfinished content preview');
    r = await f.request('/', { cookie: site + '; ' + selected });
    assert.equal(r.status, 409);
    assert.equal(
      await (await f.request('/', { cookie: site })).text(),
      'private unfinished content published',
    );
    assert.equal(
      (await f.request('/_releases/status', { cookie: both + '; ' + selected })).status,
      200,
    );
    const status = await (
      await f.request('/_releases/status', { cookie: both + '; ' + selected })
    ).json();
    assert.equal(status.preview, preview);
    assert.equal(status.developer, true);
    assert.equal(
      (
        await f.request('/_releases/select', {
          method: 'POST',
          requestOrigin: 'https://evil.test',
          cookie: both,
          body: { release: preview },
        })
      ).status,
      403,
    );
    f.s.published = preview;
    await f.save();
    r = await f.request('/', { cookie: both + '; ' + selected });
    assert.equal(
      await r.text(),
      'private unfinished content preview',
      'publication must keep an existing test browser isolated until it explicitly returns to published',
    );
  } finally {
    await f.close();
  }
});
test('developer release jobs require explicit publication review and never execute shell commands in the gateway', async () => {
  const f = await fixture();
  try {
    const site = await f.login(),
      dev = await f.login(true, site),
      cookie = site + '; ' + dev;
    let r = await f.request('/_releases/jobs', {
      method: 'POST',
      cookie,
      body: { action: 'publish', release: preview },
    });
    assert.equal(r.status, 400);
    assert.deepEqual(await readdir(join(f.dir, 'jobs')), []);
    r = await f.request('/_releases/jobs', { method: 'POST', cookie, body: { action: 'stage' } });
    assert.equal(r.status, 303);
    const files = await readdir(join(f.dir, 'jobs'));
    assert.equal(files.length, 1);
    const job = JSON.parse(await readFile(join(f.dir, 'jobs', files[0]), 'utf8'));
    assert.equal(job.action, 'stage');
    assert.equal(job.status, 'queued');
    assert.equal(job.release, null);
    r = await f.request('/_releases/jobs', { method: 'POST', cookie, body: { action: 'stage' } });
    assert.equal(r.headers.get('location'), '/_releases?job=' + job.id);
    assert.equal((await readdir(join(f.dir, 'jobs'))).length, 1);
    job.status = 'succeeded';
    await writeFile(join(f.dir, 'jobs', files[0]), JSON.stringify(job));
    r = await f.request('/_releases/jobs', {
      method: 'POST',
      cookie,
      body: { action: 'publish', release: preview, confirmed: 'yes' },
    });
    assert.equal(r.status, 303);
    assert.equal((await readdir(join(f.dir, 'jobs'))).length, 2);
    r = await f.request('/_releases/review?release=' + preview, { cookie });
    assert.match(await r.text(), /Live content stays in place/);
    f.s.maintenance = true;
    await f.save();
    assert.equal((await f.request('/', { cookie: site })).status, 503);
    assert.equal((await f.request('/_releases', { cookie })).status, 200);
    assert.equal(
      (await f.request('/_releases/jobs', { method: 'POST', cookie, body: { action: 'stage' } }))
        .status,
      409,
    );
  } finally {
    await f.close();
  }
});
test('integration bearer exception stays on published data and failed-password attempts are bounded', async () => {
  const f = await fixture();
  try {
    assert.equal(
      (
        await f.request('/api/integrations/events', {
          method: 'POST',
          body: {},
          headers: { authorization: 'Bearer bad' },
        })
      ).status,
      401,
    );
    const valid = await f.request('/api/integrations/events', {
      method: 'POST',
      body: {},
      headers: { authorization: 'Bearer test-only-integration-bearer' },
    });
    assert.equal(valid.status, 200);
    assert.equal(f.calls.at(-1).label, 'published');
    const telemetry = '/api/integrations/telemetry/main/12345678-1234-4321-1234-123456789abc';
    assert.equal(
      (
        await f.request(telemetry, {
          method: 'POST',
          body: {},
          headers: { authorization: 'Bearer bad' },
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await f.request(telemetry, {
          method: 'GET',
          headers: { authorization: 'Bearer test-only-integration-bearer' },
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await f.request(telemetry, {
          method: 'POST',
          body: { samples: [] },
          headers: { authorization: 'Bearer test-only-integration-bearer' },
        })
      ).status,
      200,
    );
    assert.equal(f.calls.at(-1).label, 'published');
    for (let i = 0; i < 10; i++)
      assert.equal(
        (await f.request('/_access/login', { method: 'POST', body: { password: 'wrong' } })).status,
        401,
      );
    assert.equal(
      (await f.request('/_access/login', { method: 'POST', body: { password } })).status,
      429,
    );
  } finally {
    await f.close();
  }
});

test('finished published pages can be public while previews and publishing remain developer-only', async () => {
  const f = await fixture({ privateSite: false });
  try {
    const publicPage = await f.request('/');
    assert.equal(publicPage.status, 200);
    assert.equal(await publicPage.text(), 'private unfinished content published');
    assert.equal((await f.request('/_releases')).status, 303);
    assert.equal(
      (await f.request('/_releases/select', { method: 'POST', body: { release: preview } })).status,
      403,
    );
    const dev = await f.login(true);
    const selected = await f.request('/_releases/select', {
      method: 'POST',
      cookie: dev,
      body: { release: preview },
    });
    const chosen = selected.headers.get('set-cookie').split(';')[0];
    assert.equal(
      await (await f.request('/', { cookie: dev + '; ' + chosen })).text(),
      'private unfinished content preview',
    );
    assert.equal((await f.request('/', { cookie: chosen })).status, 409);
  } finally {
    await f.close();
  }
});

test('expired developer sessions and retired previews never redirect test writes to production', async () => {
  const f = await fixture();
  try {
    const site = await f.login(),
      dev = await f.login(true, site);
    const selected = await f.request('/_releases/select', {
      method: 'POST',
      cookie: site + '; ' + dev,
      body: { release: preview },
    });
    const chosen = selected.headers.get('set-cookie').split(';')[0];
    let before = f.calls.length;
    let response = await f.request('/api/admin/entries', {
      method: 'POST',
      cookie: site + '; ' + chosen,
      body: { title: 'must not reach live' },
    });
    assert.equal(response.status, 409);
    assert.equal(f.calls.length, before);
    f.s.releases[1].preview = false;
    await f.save();
    response = await f.request('/api/admin/entries', {
      method: 'POST',
      cookie: site + '; ' + dev + '; ' + chosen,
      body: { title: 'must stay paused' },
    });
    assert.equal(response.status, 409);
    assert.equal(f.calls.length, before);
    const status = await (
      await f.request('/_releases/status', { cookie: site + '; ' + chosen })
    ).json();
    assert.equal(status.previewUnavailable, true);
    assert.equal((await f.request('/', { cookie: site + '; ' + chosen })).status, 409);
    const clear = await f.request('/_access/clear-preview', {
      method: 'POST',
      cookie: site + '; ' + chosen,
      body: {},
    });
    assert.equal(clear.status, 303);
    assert.match(clear.headers.get('set-cookie'), /Max-Age=0/);
  } finally {
    await f.close();
  }
});

test('developer password bounds match the backend while signing secrets stay long', async () => {
  const config = { origin, passwordHash: await hashPassword(password), secret };
  for (const key of ['1234567', 'a'.repeat(513)])
    assert.throws(() => createGate({ ...config, adminKey: key }));
  assert.doesNotThrow(() => createGate({ ...config, adminKey: '12345678' }));
  assert.throws(() => createGate({ ...config, adminKey: '12345678', secret: 'short' }));
});
