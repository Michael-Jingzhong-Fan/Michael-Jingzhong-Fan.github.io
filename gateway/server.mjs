import http from 'node:http';
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Transform } from 'node:stream';
import { validHash, verifyPassword, sign, verify, equal, cookies, localPath } from './security.mjs';
import { page, loginPage, releasesPage, reviewPage, escape } from './pages.mjs';
const shaPattern = /^[a-f0-9]{40}$/;
const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const hop = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);
export function createGate(config) {
  const origin = new URL(config.origin).origin;
  if (
    origin !== config.origin ||
    (!origin.startsWith('https://') && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
  )
    throw Error('SITE_URL must be an HTTPS origin or HTTP localhost.');
  if (
    !validHash(config.passwordHash) ||
    typeof config.secret !== 'string' ||
    config.secret.length < 32 ||
    typeof config.adminKey !== 'string' ||
    Array.from(config.adminKey).length < 8 ||
    Array.from(config.adminKey).length > 512
  )
    throw Error(
      'Configure the private site password hash, cookie secret and publishing key before starting the gateway.',
    );
  const upstream = new URL(config.upstream || 'http://published-web:3000');
  if (
    upstream.protocol !== 'http:' ||
    upstream.username ||
    upstream.password ||
    upstream.pathname !== '/' ||
    upstream.search ||
    upstream.hash
  )
    throw Error('Invalid published upstream.');
  const secure = origin.startsWith('https://');
  const privateSite = config.privateSite !== false;
  const prefix = secure ? '__Host-ib-' : 'ib-';
  const names = {
    site: prefix + 'access',
    developer: prefix + 'developer',
    preview: prefix + 'preview',
  };
  const stateDir = config.stateDir || '/releases';
  let rate = { start: Date.now(), failures: 0 },
    pendingPasswords = 0,
    enqueueing = false;
  const issue = (aud, binding, data, seconds) => sign(config.secret, aud, binding, data, seconds);
  const check = (aud, binding, token) => verify(config.secret, aud, binding, token);
  function cookie(type, value, seconds) {
    return `${names[type]}=${value}; HttpOnly; SameSite=Lax; Path=/${secure ? '; Secure' : ''}${seconds === undefined ? '' : `; Max-Age=${seconds}`}`;
  }
  function base(res) {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  }
  function send(res, status, body, type = 'text/html; charset=utf-8') {
    if (type.startsWith('text/html'))
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      );
    res.writeHead(status, { 'Content-Type': type });
    res.end(body);
  }
  const json = (res, status, value) => send(res, status, JSON.stringify(value), 'application/json');
  function redirect(res, url) {
    res.writeHead(303, { Location: url });
    res.end();
  }
  function csrf(req) {
    if (req.headers.origin !== origin)
      throw Object.assign(Error('Request origin is not allowed.'), { status: 403 });
  }
  async function form(req) {
    csrf(req);
    if (!req.headers['content-type']?.startsWith('application/x-www-form-urlencoded'))
      throw Object.assign(Error('Expected a form.'), { status: 415 });
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 16384) throw Object.assign(Error('Form is too large.'), { status: 413 });
      chunks.push(chunk);
    }
    return new URLSearchParams(Buffer.concat(chunks).toString());
  }
  async function state() {
    const raw = await readFile(`${stateDir}/state.json`, 'utf8');
    if (Buffer.byteLength(raw) > 1024 * 1024) throw Error('Invalid release state');
    const s = JSON.parse(raw);
    if (
      s.version !== 1 ||
      !shaPattern.test(s.published) ||
      !Array.isArray(s.releases) ||
      s.releases.length > 100 ||
      !s.releases.some((r) => r.id === s.published) ||
      s.releases.some(
        (r) =>
          !shaPattern.test(r.id) || !shaPattern.test(r.schema) || typeof r.preview !== 'boolean',
      ) ||
      new Set(s.releases.map((r) => r.id)).size !== s.releases.length ||
      typeof s.maintenance !== 'boolean'
    )
      throw Error('Invalid release state');
    return s;
  }
  function selected(s, c, developer) {
    const p = developer && check('preview', config.adminKey, c[names.preview]);
    return p && s.releases.some((r) => r.id === p.id && r.preview) ? p.id : null;
  }
  async function jobStatus(id) {
    if (!uuidPattern.test(id || '')) return null;
    try {
      const raw = await readFile(`${stateDir}/jobs/${id}.json`, 'utf8');
      if (raw.length > 200000) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  async function latestJob() {
    try {
      const files = (await readdir(`${stateDir}/jobs`)).filter(
        (f) => uuidPattern.test(f.slice(0, -5)) && f.endsWith('.json'),
      );
      const jobs = await Promise.all(files.slice(-200).map((f) => jobStatus(f.slice(0, -5))));
      return (
        jobs
          .filter(Boolean)
          .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0] || null
      );
    } catch {
      return null;
    }
  }
  async function proxy(req, res, host) {
    const parsed = new URL(req.url, 'http://local');
    const destination = new URL(host);
    destination.pathname = parsed.pathname;
    destination.search = parsed.search;
    const headers = {};
    const connectionTokens = new Set(
      String(req.headers.connection || '')
        .toLowerCase()
        .split(',')
        .map((x) => x.trim()),
    );
    for (const [k, v] of Object.entries(req.headers))
      if (!hop.has(k) && !connectionTokens.has(k)) headers[k] = v;
    headers.host = destination.host;
    headers['x-forwarded-proto'] = secure ? 'https' : 'http';
    headers['x-forwarded-host'] = new URL(origin).host;
    headers.cookie = String(headers.cookie || '')
      .split(';')
      .filter((p) => !Object.values(names).includes(p.trim().split('=')[0]))
      .join(';');
    const bodyLimit = parsed.pathname === '/api/admin/assets' ? 65 * 1024 * 1024 : 14 * 1024 * 1024;
    if (Number(headers['content-length'] || 0) > bodyLimit)
      return json(res, 413, { error: 'Request is too large.' });
    const target = http.request(destination, { method: req.method, headers }, (response) => {
      const out = {};
      const tokens = new Set(
        String(response.headers.connection || '')
          .toLowerCase()
          .split(',')
          .map((x) => x.trim()),
      );
      for (const [k, v] of Object.entries(response.headers))
        if (
          v !== undefined &&
          !hop.has(k) &&
          !tokens.has(k) &&
          !['cache-control', 'expires', 'x-robots-tag'].includes(k)
        )
          out[k] = v;
      out['cache-control'] = 'private, no-store';
      out['x-robots-tag'] = 'noindex, nofollow';
      res.writeHead(response.statusCode || 502, out);
      response.on('error', () => res.destroy());
      response.pipe(res);
    });
    target.setTimeout(35000, () => target.destroy(Error('Upstream timeout')));
    target.on('error', () => {
      if (!res.headersSent) json(res, 503, { error: 'This version is temporarily unavailable.' });
      else res.destroy();
    });
    let size = 0;
    const budget = new Transform({
      transform(chunk, encoding, done) {
        size += chunk.length;
        done(size > bodyLimit ? Error('Request too large') : null, chunk);
      },
    });
    budget.on('error', () => {
      target.destroy();
      if (!res.headersSent) json(res, 413, { error: 'Request is too large.' });
    });
    req.on('aborted', () => target.destroy());
    res.on('close', () => {
      if (!res.writableEnded) target.destroy();
    });
    req.pipe(budget).pipe(target);
  }
  const server = http.createServer(async (req, res) => {
    base(res);
    try {
      if (!req.url.startsWith('/') || req.url.startsWith('//') || req.url.includes('\\'))
        return json(res, 400, { error: 'Invalid request path.' });
      const u = new URL(req.url, 'http://local');
      const p = u.pathname;
      const c = cookies(req.headers.cookie);
      const site = !privateSite || check('site', config.passwordHash, c[names.site]);
      const developer = !!(site && check('developer', config.adminKey, c[names.developer]));
      if (p === '/_access/ready' && ['GET', 'HEAD'].includes(req.method)) {
        await state();
        return json(res, 200, { status: 'gate-ready' });
      }
      if (p === '/_access/login' && req.method === 'GET')
        return send(res, 200, loginPage({ next: localPath(u.searchParams.get('next')) }));
      if ((p === '/_access/login' || p === '/_releases/login') && req.method === 'POST') {
        if (p === '/_releases/login' && !site)
          return redirect(res, '/_access/login?next=/_releases');
        const data = await form(req);
        const isDev = p === '/_releases/login';
        const candidate = data.get('password') || '';
        if (Date.now() - rate.start > 60000) rate = { start: Date.now(), failures: 0 };
        if (rate.failures >= 10 || pendingPasswords >= 2)
          return send(
            res,
            429,
            loginPage({
              developer: isDev,
              error: 'Too many attempts. Please wait a minute and try again.',
            }),
          );
        pendingPasswords++;
        let valid;
        try {
          valid = isDev
            ? Array.from(candidate).length <= 512 && equal(candidate, config.adminKey)
            : await verifyPassword(candidate, config.passwordHash);
        } finally {
          pendingPasswords--;
        }
        if (!valid) {
          rate.failures++;
          return send(
            res,
            401,
            loginPage({
              developer: isDev,
              error: 'The password or key was not recognised.',
              next: localPath(data.get('next')),
            }),
          );
        }
        const seconds = isDev ? 12 * 3600 : data.get('remember') === 'yes' ? 30 * 86400 : 12 * 3600;
        res.setHeader(
          'Set-Cookie',
          cookie(
            isDev ? 'developer' : 'site',
            issue(
              isDev ? 'developer' : 'site',
              isDev ? config.adminKey : config.passwordHash,
              {},
              seconds,
            ),
            isDev || data.get('remember') === 'yes' ? seconds : undefined,
          ),
        );
        const next = localPath(data.get('next'), isDev ? '/_releases' : '/');
        return redirect(res, next.startsWith('/_access') ? '/' : next);
      }
      if (!site) {
        // Tool ingestion remains authenticated with its separate, server-held bearer key.
        if (
          (p === '/api/integrations/events' ||
            /^\/api\/integrations\/telemetry\/[a-z0-9_-]+\/[a-f0-9-]{36}$/.test(p)) &&
          req.method === 'POST' &&
          config.integrationKey &&
          equal(req.headers.authorization || '', `Bearer ${config.integrationKey}`)
        )
          return await proxy(req, res, upstream);
        if (
          p.startsWith('/api/') ||
          p.startsWith('/_next/') ||
          !['GET', 'HEAD'].includes(req.method)
        )
          return json(res, 401, { error: 'Sign in to view this private website.' });
        return redirect(res, `/_access/login?next=${encodeURIComponent(localPath(req.url))}`);
      }
      if (p === '/_access/clear-preview' && req.method === 'POST') {
        await form(req);
        res.setHeader('Set-Cookie', cookie('preview', '', 0));
        return redirect(res, '/');
      }
      if (p === '/_access/logout' && req.method === 'POST') {
        await form(req);
        res.setHeader(
          'Set-Cookie',
          Object.keys(names).map((t) => cookie(t, '', 0)),
        );
        res.setHeader('Clear-Site-Data', '"cache"');
        return redirect(res, privateSite ? '/_access/login' : '/');
      }
      if (p === '/_releases/login' && req.method === 'GET')
        return developer
          ? redirect(res, '/_releases')
          : send(res, 200, loginPage({ developer: true, next: '/_releases' }));
      if (p === '/_releases/status' && req.method === 'GET') {
        const s = await state(),
          preview = selected(s, c, developer);
        return json(res, 200, {
          enabled: true,
          privateSite,
          developer,
          preview,
          previewUnavailable: !!c[names.preview] && !preview,
          published: s.published,
          maintenance: !!s.maintenance,
        });
      }
      if (p === '/_releases' || p.startsWith('/_releases/')) {
        if (!developer)
          return req.method === 'GET'
            ? redirect(res, '/_releases/login')
            : json(res, 403, { error: 'Unlock developer controls first.' });
        const s = await state();
        if (p === '/_releases' && req.method === 'GET')
          return send(
            res,
            200,
            releasesPage(s, {
              preview: selected(s, c, developer),
              job: u.searchParams.has('job')
                ? await jobStatus(u.searchParams.get('job'))
                : await latestJob(),
            }),
          );
        if (p === '/_releases/review' && req.method === 'GET') {
          const r = s.releases.find((r) => r.id === u.searchParams.get('release'));
          return r && r.id !== s.published
            ? send(
                res,
                200,
                reviewPage(
                  {
                    ...r,
                    schemaChanged:
                      r.schema !== s.releases.find((item) => item.id === s.published)?.schema,
                  },
                  s.published,
                ),
              )
            : json(res, 404, { error: 'Release not found.' });
        }
        if (p === '/_releases/jobs' && req.method === 'POST') {
          const data = await form(req);
          const action = data.get('action');
          if (!['stage', 'publish'].includes(action))
            return json(res, 400, { error: 'Invalid release action.' });
          if (s.maintenance)
            return json(res, 409, { error: 'A release is being applied or needs recovery.' });
          if (
            action === 'publish' &&
            (data.get('confirmed') !== 'yes' ||
              !s.releases.some((r) => r.id === data.get('release')))
          )
            return json(res, 400, { error: 'Review and confirm a valid release first.' });
          if (enqueueing)
            return json(res, 409, { error: 'A release request is being queued. Please refresh.' });
          enqueueing = true;
          try {
            const active = await latestJob();
            if (active && ['queued', 'running'].includes(active.status))
              return redirect(res, `/_releases?job=${active.id}`);
            const id = randomUUID();
            const job = {
              id,
              action,
              release: action === 'publish' ? data.get('release') : null,
              allowMigrations: data.get('allowMigrations') === 'yes',
              status: 'queued',
              createdAt: new Date().toISOString(),
              message: 'Waiting for the release worker.',
            };
            await writeFile(`${stateDir}/jobs/${id}.json`, JSON.stringify(job), {
              flag: 'wx',
              mode: 0o600,
            });
            return redirect(res, `/_releases?job=${id}`);
          } finally {
            enqueueing = false;
          }
        }
        if (p === '/_releases/select' && req.method === 'POST') {
          const data = await form(req),
            id = data.get('release');
          if (id !== 'published' && !s.releases.some((r) => r.id === id && r.preview))
            return json(res, 404, { error: 'Preview not found.' });
          res.setHeader(
            'Set-Cookie',
            cookie(
              'preview',
              id === 'published' ? '' : issue('preview', config.adminKey, { id }, 12 * 3600),
              id === 'published' ? 0 : 12 * 3600,
            ),
          );
          return redirect(res, '/');
        }
        if (p === '/_releases/logout' && req.method === 'POST') {
          await form(req);
          res.setHeader('Set-Cookie', [cookie('developer', '', 0), cookie('preview', '', 0)]);
          return redirect(res, '/');
        }
        return json(res, 404, { error: 'Not found.' });
      }
      const s = await state();
      const activePreview = selected(s, c, developer);
      if (c[names.preview] && !activePreview) {
        if (
          p.startsWith('/api/') ||
          p.startsWith('/_next/') ||
          !['GET', 'HEAD'].includes(req.method)
        )
          return json(res, 409, {
            error:
              'This preview expired or is unavailable. Open developer controls to reselect it, or explicitly return to published before continuing.',
          });
        return send(
          res,
          409,
          page(
            'Preview unavailable',
            `<div class="eyebrow">PREVIEW PAUSED</div><h1>Your test space is paused.</h1><p>The preview or developer session has expired, or this preview has been retired. No request was sent to live content. Unlock developer controls to choose a preview, or explicitly return to published.</p><div class="actions"><a class="button quiet" href="/_releases">Developer controls</a><form method="post" action="/_access/clear-preview"><button>Return to published version</button></form></div>`,
          ),
        );
      }
      if (p.startsWith('/_access/')) return json(res, 404, { error: 'Not found.' });
      if (s.maintenance)
        return send(
          res,
          503,
          page(
            'A little maintenance',
            '<h1>A new chapter is arriving.</h1><p>Please try again shortly.</p><a href="/_releases">Developer controls</a>',
          ),
        );
      const preview = activePreview;
      return await proxy(
        req,
        res,
        preview
          ? new URL(
              config.previewOrigin?.(preview) || `http://preview-${preview.slice(0, 12)}:3000`,
            )
          : upstream,
      );
    } catch (error) {
      if (!res.headersSent)
        send(
          res,
          error.status || 503,
          page(
            'Please try again',
            `<h1>A moment, please.</h1><p>${escape(error.status ? error.message : 'The private gateway or release state is temporarily unavailable.')}</p>`,
          ),
        );
      else res.destroy();
    }
  });
  server.requestTimeout = 45000;
  server.headersTimeout = 15000;
  return server;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = createGate({
    origin: process.env.SITE_URL,
    privateSite: process.env.SITE_PRIVATE !== 'false',
    passwordHash: process.env.SITE_PASSWORD_HASH,
    secret: process.env.GATE_COOKIE_SECRET,
    adminKey: process.env.ADMIN_KEY,
    integrationKey: process.env.INTEGRATION_KEY,
    upstream: process.env.PUBLISHED_UPSTREAM,
    stateDir: process.env.RELEASE_STATE_DIR,
  });
  server.listen(Number(process.env.PORT || 3000), '0.0.0.0', () =>
    console.log('Private gateway ready'),
  );
  for (const signal of ['SIGTERM', 'SIGINT'])
    process.on(signal, () => server.close(() => process.exit(0)));
}
