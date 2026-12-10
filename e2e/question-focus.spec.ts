import { expect, test } from '@playwright/test';
import { randomBytes } from 'node:crypto';

test('mostra uma questão por vez e preserva a resposta ao navegar', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill('Aluno foco');
  await page.getByLabel('E-mail').fill(`foco-${randomBytes(5).toString('hex')}@example.test`);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await page.getByRole('link', { name: 'Abrir desafio' }).click();
  await page.getByLabel(/Li e aceito/).check();
  await page.getByRole('button', { name: 'Aceitar e continuar' }).click();
  await page.getByRole('button', { name: 'Iniciar prova (tela cheia)' }).click();

  const exam = page.getByRole('region', { name: 'Questões da prova Data Engineer' });
  const question = exam.locator('li.question-item');
  await expect(question).toHaveCount(1);
  await expect(exam.getByText('Questão 1 de 8')).toBeVisible();
  await expect.poll(async () => (await question.boundingBox())?.y ?? Number.POSITIVE_INFINITY).toBeLessThan(300);
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-questao-1-viewport.png` });
  const firstPrompt = await question.locator('p b').first().textContent();
  await question.locator('input[type="radio"]').nth(1).check();
  await question.getByLabel(/Justificativa da quest/).fill('A evidência do enunciado sustenta esta resposta.');
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-questao-1.png`, fullPage: true });

  await exam.getByRole('button', { name: 'Próxima questão' }).click();
  await expect(question).toHaveCount(1);
  await expect(exam.getByText('Questão 2 de 8')).toBeVisible();
  await expect(question.locator('p b').first()).not.toHaveText(firstPrompt ?? '');
  await expect(exam.getByRole('button', { name: 'Enviar prova final' })).toHaveCount(0);
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-questao-2.png`, fullPage: true });

  await exam.getByRole('button', { name: 'Questão anterior' }).click();
  await expect(question.locator('input[type="radio"]').nth(1)).toBeChecked();
  await expect(question.getByLabel(/Justificativa da quest/)).toHaveValue('A evidência do enunciado sustenta esta resposta.');
  for (let index = 1; index < 8; index += 1) {
    await exam.getByRole('button', { name: 'Próxima questão' }).click();
  }
  await expect(exam.getByText('Questão 8 de 8')).toBeVisible();
  await expect(exam.getByRole('button', { name: 'Enviar prova final' })).toBeVisible();
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-questao-final.png`, fullPage: true });
});
