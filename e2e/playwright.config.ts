import { defineConfig, devices } from '@playwright/test';
import { readSettings } from './support/settings.mjs';

export default defineConfig({
  testDir: './tests',
  // Every open screen of the company reacts to the changes of the others (real-time notices), so the tests take turns.
  workers: 1,
  fullyParallel: false,
  // A test that needs a second chance is a problem to look at, not to hide.
  retries: 0,
  forbidOnly: true,
  // Limits, not waits: SQL Server runs under emulation on Apple Silicon and is slow when the computer is busy.
  timeout: 180_000,
  expect: { timeout: 30_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: readSettings().E2E_BASE_URL,
    locale: 'es-DO',
    timezoneId: 'America/Santo_Domingo',
    actionTimeout: 30_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  }
});
