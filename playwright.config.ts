import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  use: {
    ...devices['iPhone SE (3rd gen)'], // WebKit, 375 px wide
    baseURL: 'http://localhost:5173',
  },
  webServer: { command: 'npm run dev', url: 'http://localhost:5173', reuseExistingServer: true },
})
