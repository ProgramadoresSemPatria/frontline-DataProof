import { randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('landing abre Paths e mantém a tentativa acessível', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Criar conta' }).first().click();
  await page.getByLabel('Nome').fill('Aluna Paths');
  await page.getByLabel('E-mail').fill(`paths-${randomBytes(4).toString('hex')}@example.test`);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
  await expect(page.getByRole('heading', { name: 'Escolha seu Path.' })).toBeVisible();
  await expect(page.locator('.tracks-card')).toHaveCount(3);
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-trilhas-paths.png`, fullPage: true });

  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: /Iniciar tentativa/ }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  await page.goto('/trilhas');
  await expect(page.locator('[data-track="data-engineer"]').getByRole('link', { name: /Continuar/ })).toBeVisible();
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-trilhas-ativa.png`, fullPage: true });
});
