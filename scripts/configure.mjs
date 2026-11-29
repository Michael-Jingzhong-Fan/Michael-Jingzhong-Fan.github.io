import { randomBytes } from 'node:crypto';
import { writeFileSync, existsSync } from 'node:fs';
if (existsSync('.env.deploy'))
  throw new Error(
    '.env.deploy already exists; edit it without regenerating the database password.',
  );
const input = process.argv[2] || 'http://localhost:3000';
const url = new URL(input.includes('://') ? input : `https://${input}`);
if (
  url.username ||
  url.password ||
  url.search ||
  url.hash ||
  url.pathname !== '/' ||
  !['https:', 'http:'].includes(url.protocol) ||
  (url.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(url.hostname))
)
  throw new Error('Use an HTTPS domain or HTTP localhost origin.');
writeFileSync(
  '.env.deploy',
  `SITE_URL=${url.origin}\nSITE_ADDRESS=${url.host}\nWEB_PORT=${url.port || 3000}\nPOSTGRES_PASSWORD=${randomBytes(32).toString('hex')}\nADMIN_KEY=${randomBytes(32).toString('hex')}\nSEED_CONTENT=true\n`,
  { flag: 'wx', mode: 0o600 },
);
console.log('Created private .env.deploy. Keep it out of Git; ADMIN_KEY signs into /studio.');
