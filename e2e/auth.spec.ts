import { expect, test } from '@playwright/test';
import { randomBytes } from 'node:crypto';

test('cadastro e entrada preservam o acesso à conta', async ({ page }) => {
  const email = `auth-${randomBytes(6).toString('hex')}@example.test`;
  const screenshot = (name: string) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-auth-${name}.png`, fullPage: true });

  await page.goto('/cadastro');
  await expect(page.getByRole('heading', { name: 'Crie sua conta e escolha seu Path.' })).toBeVisible();
  await screenshot('cadastro');
  await page.getByLabel('Nome').fill('Pessoa de teste');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page.locator('header.top').getByRole('link', { name: 'Criar conta' })).toBeVisible();

  await page.goto('/entrar');
  await expect(page.getByRole('heading', { name: 'Continue de onde parou.' })).toBeVisible();
  await screenshot('entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
});
