import { defineConfig, devices } from '@playwright/test';

/**
 * E2E com banco real (MongoDB) e build de produção. Prints de todas as telas em e2e/screenshots (fora do git).
 * Requer MONGODB_URI, SESSION_SECRET e VARIANT_SECRET no ambiente (a CI gera os segredos).
 */
const PORT = Number(process.env.E2E_PORT ?? 3100);
export const E2E_DB_NAME = process.env.E2E_MONGODB_DB?.trim() || 'dataproof_e2e';
if (!/^dataproof_e2e(?:_[a-z0-9]+)*$/.test(E2E_DB_NAME)) {
  throw new Error('E2E_MONGODB_DB deve ser dataproof_e2e ou usar o prefixo dataproof_e2e_. O banco de teste é reinicializado.');
}
const useLiveProvider = process.env.E2E_OPENAI_LIVE === '1';
if (useLiveProvider && (!process.env.OPENAI_API_KEY?.trim() || !process.env.OPENAI_MODEL?.trim())) {
  throw new Error('E2E_OPENAI_LIVE=1 requer OPENAI_API_KEY e OPENAI_MODEL.');
}
// Câmera e microfone falsos do Chrome (sem rosto; bipe curto no áudio) e permissões concedidas.
const fakeMedia = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'];
const camera = { permissions: ['camera', 'microphone'], launchOptions: { args: fakeMedia } };
// Fala sintetizada de teste: o Chrome lê o WAV como se viesse do microfone.
const fakeVoice = { permissions: ['camera', 'microphone'], launchOptions: {
  args: [...fakeMedia, '--use-file-for-fake-audio-capture=e2e/fixtures/defesa-fala-sintetica.wav'],
} };
// Foto com dois rostos (pessoas fictícias) como câmera; o .y4m é gerado em e2e/global-setup.ts.
export const TWO_FACES_Y4M = 'e2e/fixtures/.generated/dois-rostos.y4m';
const twoFaces = { ...camera, launchOptions: { args: [...fakeMedia, `--use-file-for-fake-video-capture=${TWO_FACES_Y4M}`] } };
export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
    video: process.env.E2E_RECORD_VIDEO === '1' ? 'on' : 'off',
  },
  projects: [
    { name: 'desktop', testIgnore: /two-faces|voice-chat|voice-real/, use: { viewport: { width: 1440, height: 1000 }, ...camera } },
    { name: 'mobile', testIgnore: /two-faces|voice-chat|voice-real/, use: { ...devices['Pixel 7'], ...camera } },
    { name: 'desktop-dois-rostos', testMatch: /two-faces\.spec\.ts/, use: { viewport: { width: 1440, height: 1000 }, ...twoFaces } },
    { name: 'desktop-voz', testMatch: /voice-chat\.spec\.ts/, use: { viewport: { width: 1440, height: 1000 }, ...fakeVoice } },
    { name: 'mobile-voz', testMatch: /voice-chat\.spec\.ts/, use: { ...devices['Pixel 7'], ...fakeVoice } },
    { name: 'desktop-voz-real', testMatch: /voice-real\.spec\.ts/, use: { viewport: { width: 1440, height: 1000 }, ...fakeVoice } },
    { name: 'mobile-voz-real', testMatch: /voice-real\.spec\.ts/, use: { ...devices['Pixel 7'], ...fakeVoice } },
  ],
  webServer: {
    command: `npm run build && node ${useLiveProvider ? '' : '--import ./e2e/credential-test-key.mjs '}./node_modules/next/dist/bin/next start -p ${PORT} -H 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}`,
    timeout: 240_000,
    reuseExistingServer: false,
    env: {
      MONGODB_DB: E2E_DB_NAME,
      ADMIN_INSIGHTS_ENABLED: '1',
      CREDENTIAL_BASE_URL: 'https://example.test',
      CREDENTIAL_ISSUER_NAME: '',
      CREDENTIAL_SIGNING_KEY_JSON: '',
      A7_AI_ENABLED: '1',
      ...(!useLiveProvider ? {
        OPENAI_API_KEY: 'e2e-test-key', OPENAI_MODEL: 'e2e-mock',
        NODE_OPTIONS: '--require ./e2e/mock-defense-openai.cjs --require ./e2e/mock-openai.cjs',
      } : {}),
    },
  },
});
