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
  // Each has its own output, so they can run at the same time. It has to stay inside
  // `test-results`: the dev server reloads the page for any other file that changes.
  projects: [
    {
      name: 'chromium',
      testIgnore: 'build/**',
      outputDir: 'test-results/chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    // `pnpm test:browsers`. Slower, so not part of every check.
    {
      name: 'firefox',
      // Without a window it draws WebGL on the processor, which takes several times as long.
      timeout: 45_000,
      testIgnore: 'build/**',
      outputDir: 'test-results/firefox',
      use: { ...devices['Desktop Firefox'], viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'webkit',
      testIgnore: 'build/**',
      outputDir: 'test-results/webkit',
      use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: {
    command: 'pnpm dev',
    url: 'http://localhost:5173/prototype.html',
    reuseExistingServer: true,
  },
})
