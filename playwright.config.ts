import { defineConfig, devices } from '@playwright/test';

/**
 * E2E com banco real (MongoDB) e build de produção. Prints de todas as telas em e2e/screenshots (fora do git).
 * Requer MONGODB_URI, SESSION_SECRET e VARIANT_SECRET no ambiente (a CI gera os segredos).
 */
const PORT = 3100;
export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 1000 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `npm run build && npx next start -p ${PORT} -H 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}`,
    timeout: 240_000,
    reuseExistingServer: !process.env.CI,
    env: { MONGODB_DB: process.env.MONGODB_DB ?? 'dataproof_e2e' },
  },
});
