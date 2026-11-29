import { generateKeyPairSync } from 'node:crypto';
import { writeFileSync } from 'node:fs';
const subject = process.argv[2];
let url;
try {
  url = new URL(subject);
} catch {
  throw new Error('Usage: npm run push:keys -- mailto:you@example.com');
}
if (
  !['mailto:', 'https:'].includes(url.protocol) ||
  subject.length > 300 ||
  /[\u0000-\u0020\u007f]/.test(subject) ||
  url.username ||
  url.password ||
  (url.protocol === 'mailto:' && !url.pathname.includes('@'))
)
  throw new Error('Use a mailto or HTTPS contact without credentials or whitespace.');
const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
writeFileSync(
  '.env.push',
  `VAPID_PRIVATE_KEY=${privateKey.export({ format: 'jwk' }).d}\nVAPID_SUBJECT=${subject}\n`,
  { flag: 'wx', mode: 0o600 },
);
console.log(
  'Created private .env.push. Use --env-file .env.deploy --env-file .env.push for Compose. Back up this stable key privately.',
);
