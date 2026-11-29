import { createHmac, createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const derive = promisify(scrypt);
export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 512)
    throw Error('Use 8–512 characters.');
  const salt = randomBytes(16).toString('base64url');
  const hash = await derive(password, salt, 32, { N: 32768, maxmem: 64 * 1024 * 1024 });
  return `scrypt1$${salt}$${hash.toString('base64url')}`;
}
export function validHash(hash) {
  return /^scrypt1\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/.test(hash || '');
}
export async function verifyPassword(password, encoded) {
  if (!validHash(encoded) || typeof password !== 'string' || password.length > 512) return false;
  const [, salt, expected] = encoded.split('$');
  const actual = await derive(password, salt, 32, { N: 32768, maxmem: 64 * 1024 * 1024 });
  return timingSafeEqual(actual, Buffer.from(expected, 'base64url'));
}
export const fingerprint = (value) => createHash('sha256').update(value).digest('hex');
export function equal(a, b) {
  return timingSafeEqual(Buffer.from(fingerprint(a)), Buffer.from(fingerprint(b)));
}
export function sign(secret, audience, binding, data = {}, seconds = 3600, now = Date.now()) {
  const body = Buffer.from(
    JSON.stringify({
      ...data,
      aud: audience,
      bind: fingerprint(binding),
      exp: Math.floor(now / 1000) + seconds,
      nonce: randomBytes(12).toString('hex'),
    }),
  ).toString('base64url');
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}
export function verify(secret, audience, binding, token, now = Date.now()) {
  try {
    if (typeof token !== 'string' || token.length > 4096) return null;
    const [body, signature, ...rest] = token.split('.');
    if (
      rest.length ||
      !signature ||
      !equal(signature, createHmac('sha256', secret).update(body).digest('base64url'))
    )
      return null;
    const data = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (
      data.aud !== audience ||
      data.bind !== fingerprint(binding) ||
      !Number.isInteger(data.exp) ||
      data.exp <= Math.floor(now / 1000) ||
      data.exp > Math.floor(now / 1000) + 91 * 86400
    )
      return null;
    return data;
  } catch {
    return null;
  }
}
export function localPath(raw, fallback = '/') {
  if (
    typeof raw !== 'string' ||
    raw.length > 2000 ||
    !raw.startsWith('/') ||
    raw.startsWith('//') ||
    /[\\\u0000-\u0020\u007f]/.test(raw)
  )
    return fallback;
  try {
    const u = new URL(raw, 'https://local.invalid');
    return u.origin === 'https://local.invalid' ? u.pathname + u.search : fallback;
  } catch {
    return fallback;
  }
}
export function cookies(raw = '') {
  const result = {};
  for (const item of raw.split(';')) {
    const i = item.indexOf('=');
    if (i > 0) {
      const k = item.slice(0, i).trim();
      if (result[k] === undefined) result[k] = item.slice(i + 1).trim();
    }
  }
  return result;
}
