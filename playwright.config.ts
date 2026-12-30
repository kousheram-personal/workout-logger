import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 45000,
  fullyParallel: true,
  workers: 4,
  reporter: [['list']],
  use: { actionTimeout: 8000, baseURL: 'http://localhost:4173', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, permissions: [] },
  webServer: { command: 'npm run preview', url: 'http://localhost:4173', reuseExistingServer: false },
});
