import { defineConfig, devices } from '@playwright/test'

/** Tests the finished app, apart from the others because it has to be built first. */
export default defineConfig({
  testDir: 'tests/build',
  timeout: 15_000,
  reporter: [['list']],
  outputDir: 'test-results/build',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
  },
  // Always built afresh, so it is tested as it is now.
  webServer: {
    command: 'pnpm vite build && pnpm preview',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
  },
})
