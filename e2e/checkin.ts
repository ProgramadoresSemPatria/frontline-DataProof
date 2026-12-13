import { expect, type Page } from '@playwright/test';

/** Check-in obrigatório (P37): selfie e documento com a câmera falsa, após o aceite do termo. */
export async function completeCheckIn(page: Page, shot?: (name: string) => Promise<unknown>) {
  const card = page.getByRole('region', { name: 'Check-in' });
  await expect(card).toBeVisible();
  await expect.poll(() => card.getByLabel('Câmera do check-in').evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 15_000 }).toBeGreaterThan(0);
  await shot?.('checkin-selfie');
  await card.getByRole('button', { name: 'Tirar selfie' }).click();
  await expect(card.getByText('Selfie: enviada')).toBeVisible();
  await shot?.('checkin-documento');
  await card.getByRole('button', { name: 'Fotografar documento' }).click();
  await expect(page.getByRole('heading', { name: 'Modo prova' })).toBeVisible();
}
