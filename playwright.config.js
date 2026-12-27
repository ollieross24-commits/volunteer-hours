import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'test/e2e',
  outputDir: 'test-results',
  use: {
    ...devices['Pixel 7'],
    baseURL: 'http://localhost:4175/volunteer-hours/',
    trace: 'off',
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  webServer: { command: 'node test/serve.mjs', url: 'http://localhost:4175/', env: { PORT: '4175' }, reuseExistingServer: false },
});
