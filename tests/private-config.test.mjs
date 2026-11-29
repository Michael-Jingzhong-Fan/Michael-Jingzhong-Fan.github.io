import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, stat, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { verifyPassword } from '../gateway/security.mjs';
test('private setup stores only a restrictive salted hash, preserves the signing key and refuses accidental overwrite', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'private-config-'));
  const script = resolve('scripts/configure-private.mjs');
  const run = (password, args = []) =>
    spawnSync(process.execPath, [script, ...args], { cwd: dir, input: password, encoding: 'utf8' });
  const parse = (raw) =>
    Object.fromEntries(
      raw
        .trim()
        .split('\n')
        .map((line) => {
          const at = line.indexOf('=');
          return [line.slice(0, at), line.slice(at + 1).replace(/^'|'$/g, '')];
        }),
    );
  try {
    const first = run('test-only-setup-password', ['--initial=' + 'a'.repeat(40)]);
    assert.equal(first.status, 0);
    assert.ok(!first.stdout.includes('test-only-setup-password'));
    const raw = await readFile(join(dir, '.env.gate'), 'utf8'),
      initial = parse(raw);
    assert.equal((await stat(join(dir, '.env.gate'))).mode & 0o777, 0o600);
    assert.ok(!raw.includes('test-only-setup-password'));
    assert.equal(
      await verifyPassword('test-only-setup-password', initial.SITE_PASSWORD_HASH),
      true,
    );
    assert.equal(initial.SITE_PRIVATE, 'true');
    assert.notEqual(run('different-password').status, 0);
    assert.equal(await readFile(join(dir, '.env.gate'), 'utf8'), raw);
    assert.equal(run('test-only-replacement-password', ['--replace']).status, 0);
    const replaced = parse(await readFile(join(dir, '.env.gate'), 'utf8'));
    assert.equal(replaced.GATE_COOKIE_SECRET, initial.GATE_COOKIE_SECRET);
    assert.equal(replaced.INITIAL_PUBLISHED_SHA, initial.INITIAL_PUBLISHED_SHA);
    assert.equal(
      await verifyPassword('test-only-setup-password', replaced.SITE_PASSWORD_HASH),
      false,
    );
    assert.equal(
      await verifyPassword('test-only-replacement-password', replaced.SITE_PASSWORD_HASH),
      true,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
