import { readFileSync, writeFileSync, existsSync, renameSync, chmodSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { hashPassword } from '../gateway/security.mjs';
const replace = process.argv.includes('--replace');
if (existsSync('.env.gate') && !replace)
  throw Error(
    'Private settings already exist; use --replace only to deliberately change the password.',
  );
const password = readFileSync(0, 'utf8');
const hash = await hashPassword(password);
const old = existsSync('.env.gate')
  ? Object.fromEntries(
      readFileSync('.env.gate', 'utf8')
        .split('\n')
        .filter((l) => l.includes('='))
        .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
    )
  : {};
const initial =
  process.argv.find((a) => a.startsWith('--initial='))?.slice(10) ||
  old.INITIAL_PUBLISHED_SHA ||
  '';
if (initial && !/^[a-f0-9]{40}$/.test(initial)) throw Error('Invalid initial revision');
const raw = `SITE_PRIVATE=${old.SITE_PRIVATE || 'true'}\nSITE_PASSWORD_HASH='${hash}'\nGATE_COOKIE_SECRET=${/^[a-f0-9]{64}$/.test(old.GATE_COOKIE_SECRET || '') ? old.GATE_COOKIE_SECRET : randomBytes(32).toString('hex')}\nDEVELOPMENT_BRANCH=${old.DEVELOPMENT_BRANCH || 'recovery/in-between'}\nMAX_PREVIEWS=${old.MAX_PREVIEWS || '3'}\nINITIAL_PUBLISHED_SHA=${initial}\n`;
const temporary = `.env.gate.next-${process.pid}-${randomBytes(6).toString('hex')}`;
writeFileSync(temporary, raw, { flag: 'wx', mode: 0o600 });
renameSync(temporary, '.env.gate');
chmodSync('.env.gate', 0o600);
console.log(
  'Private password hash and stable cookie key saved in .env.gate. No plaintext password was saved.',
);
