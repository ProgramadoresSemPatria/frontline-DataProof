import { expect, test } from '@playwright/test';
import { randomBytes } from 'node:crypto';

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
  await expect(page).toHaveURL(/\/trilhas$/, { timeout: 15_000 });

  for (const profile of profiles) {
    const card = page.locator(`[data-track="${profile.id}"]`);
    await expect(card.getByText('Disponível')).toBeVisible();
    await card.getByRole('button', { name: 'Iniciar tentativa' }).click();
    await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
    await expect(page.getByRole('heading', { name: profile.title })).toBeVisible();
    await page.getByRole('link', { name: 'Abrir desafio' }).click();
    await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}\/instrucoes$/);
    await expect(page.getByRole('heading', { name: 'Antes de começar a prova' })).toBeVisible();
    await expect(page.getByText(`Perfil: ${profile.title}`)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Abrir no DataProof Exam' })).toHaveAttribute(
      'href',
      /^dataproof:\/\/prova\/[a-f0-9]{24}\/desafio$/,
    );
    await expect(page.getByRole('link', { name: 'Baixar configuração dataproof.seb' })).toHaveAttribute(
      'href',
      '/dataproof.seb',
    );
    await page.getByRole('link', { name: 'Iniciar prova' }).click();

    await page.getByLabel(/Li e aceito/).check();
    await page.getByRole('button', { name: 'Aceitar e continuar' }).click();
    await page.getByRole('button', { name: 'Iniciar prova (tela cheia)' }).click();

    const exam = page.getByRole('region', { name: `Questões da prova ${profile.title}` });
    await expect(exam.getByRole('heading', { name: 'Questões da prova' })).toBeVisible();
    await expect(exam.locator('ol > li.question-item')).toHaveCount(8);
    await expect(exam.locator('[data-testid^="editor-"]')).toHaveCount(2);
    await expect(exam.locator(`[data-language="${profile.language}"]`).first()).toBeVisible();

    const publicHtml = await page.content();
    expect(publicHtml).not.toContain('correctOptionId');
    expect(publicHtml).not.toContain('parameterValues');
    expect(publicHtml).not.toContain('wrongAnswerPenalty');
    expect(publicHtml).not.toContain('qualityRubric');

    await exam.getByRole('button', { name: 'Enviar prova final' }).click();
    await expect(page.getByText('Prova enviada em')).toBeVisible();
    await page.goto('/trilhas');
  }

  if (process.env.E2E_RECORD_VIDEO === '1') await page.waitForTimeout(11_000);
});
