import { expect, test } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { completeCheckIn } from './checkin';

const profiles = [
  { id: 'data-engineer', title: 'Data Engineer', language: 'python' },
  { id: 'full-stack', title: 'Full Stack Engineer', language: 'typescript' },
  { id: 'ai-engineer', title: 'AI Engineer', language: 'ai-python' },
] as const;

test('A9: os três perfis percorrem o mesmo fluxo de tentativa e envio', async ({ page }) => {
  test.setTimeout(180_000);
  const suffix = randomBytes(4).toString('hex');
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill('Candidata A9');
  await page.getByLabel('E-mail').fill(`a9-${suffix}@example.test`);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);

  for (const profile of profiles) {
    const card = page.locator(`[data-track="${profile.id}"]`);
    await expect(card.getByText('Disponível')).toBeVisible();
    await card.getByRole('button', { name: 'Iniciar tentativa' }).click();
    await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
    await expect(page.getByRole('heading', { name: profile.title })).toBeVisible();
    await page.getByRole('link', { name: 'Abrir desafio' }).click();
    await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}\/instrucoes$/);
    await expect(page.getByRole('heading', { name: 'Antes de começar a prova' })).toBeVisible();
    await page.getByRole('link', { name: 'Iniciar prova' }).click();
    await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}\/desafio$/);
    const challengeUrl = page.url();

    await page.getByLabel(/Li e aceito/).check();
    await page.getByRole('button', { name: 'Aceitar e continuar' }).click();
    await completeCheckIn(page);
    await page.getByRole('button', { name: 'Iniciar prova (tela cheia)' }).click();

    const exam = page.getByRole('region', { name: `Questões da prova ${profile.title}` });
    await expect(exam).toBeVisible();
    await expect(exam.locator('ol > li.question-item')).toHaveCount(1);
    await expect(exam.getByLabel('Progresso da prova')).toHaveText('Questão 1 de 8');
    for (let index = 1; index < 7; index++) {
      if (profile.id === 'data-engineer' && index <= 2) {
        await exam.getByRole('textbox', { name: /Justificativa da questão/ }).fill(
          index === 1 ? 'Comparei os identificadores para remover duplicatas.' : 'Validei a receita agregada por loja e data.',
        );
      }
      await exam.getByRole('button', { name: 'Próxima questão' }).click();
    }
    await expect(exam.locator('[data-testid^="editor-"]')).toHaveCount(1);
    const editor = exam.locator(`[data-language="${profile.language}"], [data-language="sql"]`);
    await expect(editor).toBeVisible();

    const publicHtml = await page.content();
    expect(publicHtml).not.toContain('correctOptionId');
    expect(publicHtml).not.toContain('parameterValues');
    expect(publicHtml).not.toContain('wrongAnswerPenalty');
    expect(publicHtml).not.toContain('qualityRubric');

    await exam.getByRole('button', { name: 'Próxima questão' }).click();
    await expect(editor).toBeVisible();
    await exam.getByRole('button', { name: 'Enviar prova final' }).click();
    if (profile.id === 'data-engineer') {
      await expect(page).toHaveURL(challengeUrl.replace(/\/desafio$/, '/defesa'));
      await expect(page.getByRole('button', { name: 'Começar resposta 1' })).toBeVisible();
      await expect(page.getByText(/Comparei os identificadores para remover duplicatas/)).toBeVisible();
      await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-entrevista-sem-csv.png`, fullPage: true });
      await page.goto(challengeUrl);
    }
    await expect(page.getByText('Prova enviada em')).toBeVisible();
    await page.goto('/trilhas');
  }

  if (process.env.E2E_RECORD_VIDEO === '1') await page.waitForTimeout(11_000);
});
