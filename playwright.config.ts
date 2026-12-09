import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 45_000,
  fullyParallel: false,
  retries: 0,
  use: {
    baseURL: 'http://localhost:3002',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          args: ['--use-gl=angle', '--use-angle=swiftshader'],
        },
      },
    },
  ],
  webServer: {
    command: 'npx tsx server/index.ts',
    url: 'http://localhost:3002/api/health',
    reuseExistingServer: false,
    env: {
      NODE_ENV: 'production',
      PORT: '3002',
      SWARM_DB_PATH: './data/e2e-playwright.db',
    },
  },
});
