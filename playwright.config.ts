import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'tests',
  // Every test takes a few seconds, so one that waits longer than this is broken.
  timeout: 15_000,
  fullyParallel: true,
  workers: 6,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5173',
    viewport: { width: 1280, height: 800 },
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: 'build/**',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: {
    command: 'pnpm dev',
    url: 'http://localhost:5173/prototype.html',
    reuseExistingServer: true,
  },
})
