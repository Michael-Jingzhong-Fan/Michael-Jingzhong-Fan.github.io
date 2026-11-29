import { existsSync, readFileSync } from 'node:fs';

// CI uses environment bindings; local runs may use the ignored development file.
export const localEnvironment: Record<string, string> = existsSync('.env.deploy')
  ? Object.fromEntries(
      readFileSync('.env.deploy', 'utf8')
        .split('\n')
        .filter((line) => line.includes('=') && !line.startsWith('#'))
        .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
    )
  : {};
export const ownerKey = process.env.E2E_ADMIN_KEY || localEnvironment.ADMIN_KEY;
