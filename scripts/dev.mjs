import { readFileSync, existsSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
function readEnv(file) {
  return Object.fromEntries(
    readFileSync(file, 'utf8')
      .split('\n')
      .filter((l) => l.includes('=') && !l.startsWith('#'))
      .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
  );
}
const c = { ...readEnv('.env.deploy'), ...(existsSync('.env.push') ? readEnv('.env.push') : {}) };
const u = new URL(c.SITE_URL);
if (u.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(u.hostname))
  throw new Error('Use a separate local HTTP configuration for native development.');
const db = spawnSync(
  'docker',
  [
    'compose',
    '--env-file',
    '.env.deploy',
    '-f',
    'compose.yaml',
    '-f',
    'compose.dev.yaml',
    'up',
    '-d',
    '--wait',
    'db',
  ],
  { stdio: 'inherit' },
);
if (db.status) process.exit(db.status);
const env = {
  ...process.env,
  DATABASE_URL: `postgres://inbetween:${c.POSTGRES_PASSWORD}@127.0.0.1:5433/inbetween`,
  ADMIN_KEY: c.ADMIN_KEY,
  SITE_URL: c.SITE_URL,
  BACKEND_URL: 'http://127.0.0.1:8090',
  BIND_ADDRESS: '127.0.0.1:8090',
  UPLOAD_DIR: `${process.cwd()}/data/uploads`,
  INTEGRATION_KEY: c.INTEGRATION_KEY || process.env.INTEGRATION_KEY,
  VAPID_PRIVATE_KEY: c.VAPID_PRIVATE_KEY || process.env.VAPID_PRIVATE_KEY,
  VAPID_SUBJECT: c.VAPID_SUBJECT || process.env.VAPID_SUBJECT,
};
const api = spawn('cargo', ['run', '--locked', '--manifest-path', 'backend/Cargo.toml'], {
  env,
  stdio: 'inherit',
});
let web,
  stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  api.kill();
  web?.kill();
  setTimeout(() => process.exit(code), 1000);
}
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => stop());
api.on('error', (e) => {
  console.error(e.message);
  stop(1);
});
api.on('exit', (c) => {
  if (!stopping) stop(c || 1);
});
let ready = false;
for (let i = 0; i < 240 && !stopping; i++) {
  try {
    if ((await fetch(env.BACKEND_URL + '/health/ready')).ok) {
      ready = true;
      break;
    }
  } catch {}
  await new Promise((r) => setTimeout(r, 1000));
}
if (!ready) stop(1);
else {
  web = spawn(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'dev', '--hostname', '0.0.0.0', '--port', u.port || '80'],
    { env, stdio: 'inherit' },
  );
  web.on('exit', (c) => stop(c || 0));
}
