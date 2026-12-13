import { expect, test, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { completeCheckIn } from './checkin';

/** Print de cada tela, por projeto (desktop/mobile). */
const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-${name}.png`, fullPage: true });
const uniq = () => randomBytes(4).toString('hex');
const PASSWORD = 'senha-de-teste-123';

async function signUp(page: Page, name: string) {
  const email = `${name.toLowerCase()}-${uniq()}@example.test`;
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill(name);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(PASSWORD);
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
  return email;
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

test('jornada Data Engineer: cadastro, desafio e isolamento', async ({ page, browser }) => {
  test.setTimeout(180_000);
  // Telas públicas e erro de login.
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Certificação com trabalho real' })).toBeVisible();
  await expect(page.getByText('Certificados do Data Engineer ficam disponíveis após a aprovação, quando a emissão está habilitada.')).toBeVisible();
  await shot(page, '01-inicio');
  await signIn(page, 'ninguem@example.test', 'errada-errada');
  await expect(page.locator('p[role=alert]')).toHaveText('E-mail ou senha incorretos.');
  await shot(page, '02-entrar-erro');

  // Administração permanece acessível sem cadastro de conteúdo de estudo.
  await signIn(page, process.env.E2E_ADMIN_EMAIL!, process.env.E2E_ADMIN_PASSWORD!);
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading', { name: 'Tentativas recentes' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /vídeos/i })).toHaveCount(0);
  await shot(page, '03-admin');
  await page.getByRole('button', { name: 'Sair' }).click();

  // Aluno escolhe a trilha.
  await signUp(page, 'Aluna');
  await expect(page.locator('[data-track="full-stack"]').getByRole('button', { name: 'Iniciar tentativa' })).toBeEnabled();
  await shot(page, '04-trilhas');
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  await expect(page.getByText('Política de nota aprovada: corte de 75/100 e mínimo de 50% em cada componente.')).toBeVisible();
  const attemptUrl = page.url();

  // Os blocos mantêm objetivos e pré-requisitos, sem progresso por vídeo.
  await expect(page.locator('[data-block="de-ingestao"]')).toBeVisible();
  await expect(page.getByText(/marcados como assistidos/i)).toHaveCount(0);
  await shot(page, '05-tentativa');

  // Desafio: só questões de análise (alternativa + justificativa), sem envio de arquivos nem editor de código.
  await page.getByRole('link', { name: 'Abrir desafio' }).click();
  await expect(page.getByRole('heading', { name: 'Antes de começar a prova' })).toBeVisible();
  await shot(page, '05a-instrucoes-prova');
  await page.getByRole('link', { name: 'Iniciar prova' }).click();
  // Consentimento LGPD e modo prova (tela cheia) antes de ver o desafio.
  await expect(page.getByRole('region', { name: 'Consentimento' })).toBeVisible();
  await expect(page.getByText(/respostas e código/)).toHaveCount(0);
  await shot(page, '05b-consentimento');
  await page.getByLabel(/Li e aceito/).check();
  await page.getByRole('button', { name: 'Aceitar e continuar' }).click();
  await completeCheckIn(page);
  await page.getByRole('button', { name: 'Iniciar prova (tela cheia)' }).click();
  const questionBank = page.getByRole('region', { name: 'Questões da prova Data Engineer' });
  await expect(questionBank).toBeVisible();
  await expect(page.getByText(/vendas\.csv|clean\.csv/)).toHaveCount(0);
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await expect(page.locator('[data-testid^="editor-"], .monaco-editor')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Executar' })).toHaveCount(0);
  await expect(questionBank.locator('ol > li.question-item')).toHaveCount(1);
  const progress = questionBank.getByLabel('Progresso da prova');
  const total = Number((await progress.innerText()).match(/de (\d+)/)?.[1]);
  expect(total).toBeGreaterThanOrEqual(6);
  const justifications = new Map<number, string>();
  for (let number = 1; number <= total; number += 1) {
    await expect(progress).toHaveText(`Questão ${number} de ${total}`);
    const question = questionBank.locator('li.question-item').first();
    await expect(question.locator('input[type="radio"]').first()).toBeVisible();
    await question.locator('input[type="radio"]').nth(number === 1 ? 1 : 0).check();
    const justification = `Justificativa ${number}: escolhi esta alternativa pela evidência do enunciado.`;
    justifications.set(number, justification);
    await question.getByLabel(/Justificativa da quest/).fill(justification);
    if (number === 1) await shot(page, '06-desafio-questao');
    if (number < total) await questionBank.getByRole('button', { name: 'Próxima questão' }).click();
  }
  await expect(questionBank.getByText('Respostas salvas automaticamente.')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Iniciar prova (tela cheia)' }).click();
  await expect(questionBank).toBeVisible();
  await expect(progress).toHaveText(`Questão 1 de ${total}`);
  const firstQuestion = questionBank.locator('li.question-item').first();
  await expect(firstQuestion.locator('input[type="radio"]').nth(1)).toBeChecked();
  await expect(firstQuestion.getByLabel(/Justificativa da quest/)).toHaveValue(justifications.get(1)!);
  const persistedAnswers = JSON.parse(await questionBank.locator('input[name="candidateAnswers"]').inputValue()) as Record<string, unknown>[];
  expect(persistedAnswers).toHaveLength(total);
  expect(persistedAnswers.every(answer => answer.kind === 'analysis' && !('code' in answer))).toBe(true);
  const renderedExam = await page.content();
  expect(renderedExam).not.toContain('correctOptionId');
  expect(renderedExam).not.toContain('parameterValues');
  expect(renderedExam).not.toContain('wrongAnswerPenalty');
  expect(renderedExam).not.toContain('"rubric"');
  expect(renderedExam).not.toContain('"practice"');
  await shot(page, '06-desafio');
  // A rota de lote foi removida junto com o envio de CSV.
  expect((await page.request.get(`${attemptUrl}/desafio/lote`)).status()).toBe(404);

  for (let number = 1; number < total; number += 1) await questionBank.getByRole('button', { name: 'Próxima questão' }).click();
  await expect(progress).toHaveText(`Questão ${total} de ${total}`);
  await page.getByRole('button', { name: 'Enviar prova final' }).click();
  await expect(page).toHaveURL(`${attemptUrl}/defesa`);
  await expect(page.getByRole('button', { name: 'Começar resposta 1' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
  await shot(page, '10-entrevista-apos-prova');
  await page.goto(`${attemptUrl}/desafio`);
  await expect(page.getByText('Prova enviada em')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Encerrar aplicativo de prova' })).toHaveAttribute('href', '/sair-prova');
  const aiCorrection = page.getByRole('region', { name: 'Correção da prova' });
  await expect(aiCorrection.getByText(/Questões de análise:/)).toBeVisible();
  await expect(aiCorrection.getByText(/Prática|Qualidade/)).toHaveCount(0);
  expect(await page.content()).not.toContain('qualityRubric');
  await expect(page.getByRole('button', { name: 'Enviar prova final' })).toHaveCount(0);
  await page.getByText('Prova enviada em').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-10-prova-enviada-viewport.png` });
  await shot(page, '10-prova-enviada');

  // Isolamento: outro aluno não vê a tentativa.
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await signUp(otherPage, 'Outro');
  const res = await otherPage.goto(attemptUrl);
  expect(res?.status()).toBe(404);
  await expect(otherPage.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();
  await otherPage.screenshot({ path: `e2e/screenshots/${test.info().project.name}-09-isolamento.png`, fullPage: true });
  await other.close();
  if (process.env.E2E_RECORD_VIDEO === '1') await page.waitForTimeout(11_000);
});
