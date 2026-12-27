import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

// Written by "npm run stack:up" and deleted by "npm run stack:down". Never committed.
export const envFile = fileURLToPath(new URL('../.env.e2e', import.meta.url));

export function readSettings() {
  if (!existsSync(envFile)) {
    throw new Error('The test stack is not ready: run "npm run stack:up" in e2e/ first.');
  }
  return parseEnv(readFileSync(envFile, 'utf8'));
}
