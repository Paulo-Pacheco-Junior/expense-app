import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';
import { TEST_DATABASE_URL } from './tests/setup/test-env.js';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          environment: 'node',
          include: ['tests/unit/**/*.spec.ts'],
        },
      },
      {
        plugins: [
          swc.vite({
            module: { type: 'es6' },
            jsc: {
              target: 'es2022',
              keepClassNames: true,
              parser: { syntax: 'typescript', decorators: true },
              transform: {
                legacyDecorator: true,
                decoratorMetadata: true,
              },
            },
          }),
        ],
        test: {
          name: 'integration',
          environment: 'node',
          include: ['tests/integration/**/*.spec.ts'],
          pool: 'forks',
          poolOptions: {
            forks: { singleFork: true },
          },
          testTimeout: 30_000,
          hookTimeout: 30_000,
          globalSetup: ['./tests/setup/global-setup.ts'],
          setupFiles: ['./tests/setup/setup-files.ts'],
          env: {
            NODE_ENV: 'test',
            DATABASE_URL: TEST_DATABASE_URL,
            JWT_SECRET: 'test-secret-key-with-at-least-32-chars',
            STORAGE_PROVIDER: 'local',
            API_PUBLIC_URL: 'http://localhost:3333',
          },
        },
      },
    ],
  },
});
