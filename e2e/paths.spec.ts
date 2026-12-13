import { expect, test } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { completeCheckIn } from './checkin';

const profiles = [
  { id: 'full-stack', title: 'Full Stack Engineer', language: 'typescript' },
  { id: 'ai-engineer', title: 'AI Engineer', language: 'ai-python' },
] as const;

for (const profile of profiles) {
  test(`escolhe Path ${profile.title}, salva e retoma questões`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/cadastro');
    await page.getByLabel('Nome').fill('Pessoa de teste');
    await page.getByLabel('E-mail').fill(`path-${profile.id}-${randomBytes(5).toString('hex')}@example.test`);
    await page.getByLabel('Senha').fill('senha-de-teste-123');
    await page.getByRole('button', { name: 'Criar conta' }).click();
    await expect(page).toHaveURL(/\/trilhas$/);
    const choice = page.locator(`[data-track="${profile.id}"]`);
    await expect(choice.getByText('Disponível')).toBeVisible();
    await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-${profile.id}-path.png`, fullPage: true });
    await choice.getByRole('button', { name: 'Iniciar tentativa' }).click();
    await expect(page.getByRole('heading', { name: profile.title })).toBeVisible();
    await page.getByRole('link', { name: 'Abrir desafio' }).click();
    await expect(page.getByRole('heading', { name: 'Antes de começar a prova' })).toBeVisible();
    await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-${profile.id}-instrucoes.png`, fullPage: true });
    await page.getByRole('link', { name: 'Iniciar prova' }).click();
    await expect(page.getByRole('region', { name: 'Consentimento' })).toBeVisible();
    await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-${profile.id}-consentimento.png`, fullPage: true });
    await page.getByLabel(/Li e aceito/).check();
    await page.getByRole('button', { name: 'Aceitar e continuar' }).click();
    await completeCheckIn(page);
    await expect(page.getByRole('heading', { name: 'Modo prova' })).toBeVisible();
    await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-${profile.id}-modo-prova.png`, fullPage: true });
    await page.getByRole('button', { name: 'Iniciar prova (tela cheia)' }).click();
    const questions = page.getByRole('region', { name: `Questões da prova ${profile.title}` });
    await expect(questions.locator('li.question-item')).toHaveCount(1);
    await expect(questions.getByLabel('Progresso da prova')).toHaveText('Questão 1 de 8');
    await expect(page.getByText('Baixar vendas.csv')).toHaveCount(0);
    await expect(page.getByText('Envie as saídas')).toHaveCount(0);
    const first = questions.locator('li.question-item').first();
    await first.locator('input[type="radio"]').nth(1).check();
    await first.getByLabel(/Justificativa da questão/).fill('Escolhi a opção com base no enunciado.');
    await expect(questions.getByText('Respostas salvas automaticamente.')).toBeVisible();
    await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-${profile.id}-questoes.png`, fullPage: true });
    await questions.getByRole('button', { name: 'Próxima questão' }).click();
    await expect(questions.locator('li.question-item')).toHaveCount(1);
    await expect(questions.getByLabel('Progresso da prova')).toHaveText('Questão 2 de 8');
    await questions.getByRole('button', { name: 'Questão anterior' }).click();
    await expect(first.locator('input[type="radio"]').nth(1)).toBeChecked();
    await expect(first.getByLabel(/Justificativa da questão/)).toHaveValue('Escolhi a opção com base no enunciado.');
    await page.reload();
    await page.getByRole('button', { name: 'Iniciar prova (tela cheia)' }).click();
    await expect(questions.getByLabel('Progresso da prova')).toHaveText('Questão 1 de 8');
    await expect(first.locator('input[type="radio"]').nth(1)).toBeChecked();
    await expect(first.getByLabel(/Justificativa da questão/)).toHaveValue('Escolhi a opção com base no enunciado.');
    expect(await page.content()).not.toContain('correctOptionId');
    expect(await page.content()).not.toContain('qualityRubric');
    for (let index = 0; index < 6; index++) await questions.getByRole('button', { name: 'Próxima questão' }).click();
    await expect(questions.getByLabel('Progresso da prova')).toHaveText('Questão 7 de 8');
    await expect(questions.locator(`[data-language="${profile.language}"]`)).toHaveCount(1);
    await expect(questions.locator(`[data-language="${profile.language}"] .monaco-editor`)).toBeVisible();
    await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-${profile.id}-pratica.png`, fullPage: true });
    await questions.getByRole('button', { name: 'Próxima questão' }).click();
    await expect(questions.getByLabel('Progresso da prova')).toHaveText('Questão 8 de 8');
    await expect(page.getByText('Prova enviada em')).toHaveCount(0);
    await expect(questions.getByRole('button', { name: 'Enviar prova final' })).toBeVisible();
    await page.getByRole('button', { name: 'Enviar prova final' }).click();
    await expect(page.getByText('Prova enviada em')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Correção da prova' }).getByText(/Prática:/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Enviar prova final' })).toHaveCount(0);
    const review = page.locator('.exam-review');
    await expect(review).not.toHaveAttribute('open', '');
    await expect(review.getByRole('region', { name: `Questões da prova ${profile.title}` })).toBeHidden();
    await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-${profile.id}-enviada.png`, fullPage: true });
    await review.getByText('Revisar questões e respostas da prova').click();
    await expect(review.getByRole('region', { name: `Questões da prova ${profile.title}` })).toBeVisible();
  });
}
