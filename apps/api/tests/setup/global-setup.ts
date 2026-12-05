import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEST_DATABASE_URL, assertTestDatabase } from './test-env.js';

export default function globalSetup(): void {
  process.env.DATABASE_URL = TEST_DATABASE_URL;
  assertTestDatabase(TEST_DATABASE_URL);

  const apiRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../..',
  );

  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    cwd: apiRoot,
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: 'inherit',
  });
}
