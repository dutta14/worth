import { defineConfig, devices } from '@playwright/test'

process.env.TZ = 'UTC'

// Local runs use their own port so they never reuse a dev server from another checkout on 5173.
const PORT = process.env.CI ? 5173 : 5174
const ORIGIN = `http://localhost:${PORT}`

export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e-results',
  timeout: 30_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 1,
  reporter: 'html',
  use: {
    baseURL: process.env.CI ? `${ORIGIN}/worth` : ORIGIN,
    actionTimeout: 10_000,
    screenshot: 'only-on-failure',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: process.env.CI ? `npx vite preview --port ${PORT}` : `npx vite --port ${PORT} --strictPort`,
    url: `${ORIGIN}/worth/`,
    reuseExistingServer: !process.env.CI,
    // Cold start of the dev server can be slow when the pre-push hook has just run the full unit suite.
    timeout: 120_000,
  },
})
