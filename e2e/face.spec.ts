import { expect, test, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { actAsSeb } from './seb';

const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-${name}.png`, fullPage: true });

test('câmera sem rosto gera alerta, foto e aparece nos painéis', async ({ page, browser }) => {
  await actAsSeb(page);
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill('Camila');
  await page.getByLabel('E-mail').fill(`camila-${randomBytes(4).toString('hex')}@example.test`);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  const path = new URL(page.url()).pathname;
  const attemptId = path.split('/').pop()!;
  await page.goto(`${path}/instrucoes`);
  await page.getByRole('link', { name: 'Iniciar prova' }).click();
  await page.getByLabel(/Li e aceito/).check();
  await page.getByRole('button', { name: 'Aceitar e continuar' }).click();
  await page.getByRole('button', { name: 'Iniciar prova (tela cheia)' }).click();
  await expect(page.getByLabel('Prévia da câmera')).toBeVisible();

  // A câmera falsa não mostra rosto: em ~5–7 s vem o alerta sem_rosto (com duração, não câmera indisponível).
  await expect.poll(async () => (await (await page.request.get(`${path}/eventos`)).json()).events.filter((e: { type: string; evidence?: string }) => e.type === 'sem_rosto' && !e.evidence).length, { timeout: 20_000 }).toBeGreaterThan(0);
  await expect(page.getByText('Índice de integridade: 92')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/Rosto não detectado ·/)).toBeVisible();
  await shot(page, '14-painel-candidato');

  const admin = await (await browser.newContext()).newPage();
  await admin.goto('/entrar');
  await admin.getByLabel('E-mail').fill(process.env.E2E_ADMIN_EMAIL!);
  await admin.getByLabel('Senha').fill(process.env.E2E_ADMIN_PASSWORD!);
  await admin.getByRole('button', { name: 'Entrar' }).click();
  await expect(admin).toHaveURL(/\/trilhas|\/admin/);
  await admin.goto('/admin');
  await admin.getByRole('link', { name: /Integridade das provas/ }).click();
  await expect(admin).toHaveURL(/\/admin\/integridade$/);
  const row = admin.locator('tr', { has: admin.locator(`a[href="/admin/integridade/${attemptId}"]`) });
  await expect(row).toContainText('Camila');
  await shot(admin, '15-admin-integridade');
  await row.getByRole('link', { name: 'Detalhes' }).click();
  await expect(admin.getByText('Rosto não detectado: 1')).toBeVisible();
  const img = admin.getByRole('img', { name: /Rosto não detectado/ });
  await expect(img).toHaveCount(1, { timeout: 10_000 });
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await shot(admin, '16-admin-detalhe');

  // Foto só para admin.
  const src = await img.getAttribute('src');
  expect((await page.request.get(src!)).status()).toBe(404);
  await admin.context().close();
});
