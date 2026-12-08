import type { Page } from '@playwright/test';
import { SEB_CONFIG_KEY_HEADER, sebConfigKeyHash } from '../src/domain/seb';

/** Config Key fictícia só para o E2E (o servidor de teste sobe com ela em SEB_CONFIG_KEYS). */
export const SEB_TEST_CONFIG_KEY = 'e2e0'.repeat(16);

export const sebHeaders = (url: string) => ({ [SEB_CONFIG_KEY_HEADER]: sebConfigKeyHash(url, SEB_TEST_CONFIG_KEY) });

/** Faz a página se comportar como o Safe Exam Browser: header com o hash em toda requisição. */
export async function actAsSeb(page: Page) {
  await page.route('**/*', route => {
    const request = route.request();
    return route.continue({ headers: { ...request.headers(), ...sebHeaders(request.url()) } });
  });
}
