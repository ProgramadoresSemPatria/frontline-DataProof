import { expect, test, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { completeCheckIn } from './checkin';

const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-f8-${name}.png`, fullPage: true });
const startSession = (page: Page, path: string) => page.request.post(`${path}/sessao`, { data: { action: 'start' } });

test('F8: sem check-in a prova não inicia (servidor); com selfie e documento, inicia', async ({ page, browser }) => {
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill('Débora Check-in');
  await page.getByLabel('E-mail').fill(`checkin-${randomBytes(4).toString('hex')}@example.test`);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  const path = new URL(page.url()).pathname;
  const attemptId = path.split('/').pop()!;

  // Sem termo aceito, o servidor recusa até guardar a foto do check-in.
  await page.goto(`${path}/desafio`);
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
  expect((await page.request.post(`${path}/checkin?tipo=selfie`, { headers: { 'content-type': 'image/jpeg' }, data: jpeg })).status()).toBe(404);
  await page.getByLabel(/Li e aceito/).check();
  await page.getByRole('button', { name: 'Aceitar e continuar' }).click();

  // Termo aceito, sem check-in: nada de iniciar prova na tela nem no servidor.
  const card = page.getByRole('region', { name: 'Check-in' });
  await expect(card).toBeVisible();
  await expect(page.getByRole('button', { name: 'Iniciar prova (tela cheia)' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: /Questões da prova/ })).toHaveCount(0);
  expect((await startSession(page, path)).status()).toBe(404);
  await shot(page, '01-checkin-pendente');

  // Só a selfie ainda não basta.
  await expect.poll(() => card.getByLabel('Câmera do check-in').evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 15_000 }).toBeGreaterThan(0);
  await card.getByRole('button', { name: 'Tirar selfie' }).click();
  await expect(card.getByText('Selfie: enviada')).toBeVisible();
  expect((await startSession(page, path)).status()).toBe(404);
  await shot(page, '02-checkin-selfie-enviada');

  await card.getByRole('button', { name: 'Fotografar documento' }).click();
  await expect(page.getByRole('heading', { name: 'Modo prova' })).toBeVisible();
  await shot(page, '03-checkin-concluido');
  await page.getByRole('button', { name: 'Iniciar prova (tela cheia)' }).click();
  await expect(page.getByRole('region', { name: /Questões da prova/ })).toBeVisible();
  await expect(page.getByLabel('Prévia da câmera')).toBeVisible();
  await shot(page, '04-prova-iniciada');

  // Fotos guardadas e visíveis só para o admin.
  const admin = await (await browser.newContext()).newPage();
  await admin.goto('/entrar');
  await admin.getByLabel('E-mail').fill(process.env.E2E_ADMIN_EMAIL!);
  await admin.getByLabel('Senha').fill(process.env.E2E_ADMIN_PASSWORD!);
  await admin.getByRole('button', { name: 'Entrar' }).click();
  await expect(admin).toHaveURL(/\/trilhas|\/admin/);
  await admin.goto(`/admin/integridade/${attemptId}`);
  const imgs = admin.getByRole('img', { name: /^Check-in:/ });
  await expect(imgs).toHaveCount(2);
  for (const img of await imgs.all()) await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await shot(admin, '05-admin-checkin');
  expect((await page.request.get(`/admin/integridade/${attemptId}/checkin/selfie`)).status()).toBe(404);
  await admin.context().close();
});

test('F8: check-in também é exigido ao reabrir a página antes de concluir', async ({ page }) => {
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill('Eva Check-in');
  await page.getByLabel('E-mail').fill(`checkin2-${randomBytes(4).toString('hex')}@example.test`);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  const path = new URL(page.url()).pathname;
  await page.goto(`${path}/desafio`);
  await page.getByLabel(/Li e aceito/).check();
  await page.getByRole('button', { name: 'Aceitar e continuar' }).click();
  await expect(page.getByRole('region', { name: 'Check-in' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('region', { name: 'Check-in' })).toBeVisible();
  await completeCheckIn(page);
  expect((await startSession(page, path)).status()).toBe(200);
});
