import { expect, test, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { MongoClient, ObjectId } from 'mongodb';
import { completeCheckIn } from './checkin';

/**
 * F12 (P23): jornada completa de cada perfil até a decisão e o certificado.
 * A prova só tem questões de análise (sem código) e é corrigida pelo mock da IA (e2e/mock-openai.cjs).
 * A entrevista por voz só roda nos projetos *-voz; aqui a rubrica da defesa é gravada no banco e a decisão
 * é calculada pelo servidor.
 */
const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-40-jornada-${name}.png`, fullPage: true, animations: 'disabled' });
const INFRA_FAILURE = 'E2E_FALHA_INFRA';
const INFRA_FAILURE_ONCE = 'E2E_FALHA_INFRA_UMA_VEZ';
const PROFILES = [
  { id: 'data-engineer', title: 'Data Engineer' },
  { id: 'full-stack', title: 'Full Stack Engineer' },
  { id: 'ai-engineer', title: 'AI Engineer' },
] as const;
type Profile = (typeof PROFILES)[number];

async function withDb<T>(work: (database: ReturnType<MongoClient['db']>) => Promise<T>) {
  const client = await new MongoClient(process.env.MONGODB_URI!).connect();
  try { return await work(client.db(process.env.MONGODB_DB)); } finally { await client.close(); }
}

async function signUp(page: Page, name: string) {
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill(name);
  await page.getByLabel('E-mail').fill(`jornada-${randomBytes(4).toString('hex')}@example.test`);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
}

type Mode = 'aprovar' | 'reprovar' | 'falha-infra' | 'reprocessar';

/** Faz a prova do perfil pela interface (termo, check-in, questões) e envia; devolve o id da tentativa já na entrevista. */
async function takeExam(page: Page, profile: Profile, mode: Mode) {
  const tag = `${profile.id}-${mode}`;
  await signUp(page, `Jornada ${tag}`);
  await page.locator(`[data-track="${profile.id}"]`).getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  const attemptId = new URL(page.url()).pathname.split('/').pop()!;
  await page.getByRole('link', { name: 'Abrir desafio' }).click();
  await page.getByRole('link', { name: 'Iniciar prova' }).click();
  await page.getByLabel(/Li e aceito/).check();
  await page.getByRole('button', { name: 'Aceitar e continuar' }).click();
  await completeCheckIn(page, mode === 'aprovar' ? name => shot(page, `${tag}-00-${name}`) : undefined);
  await page.getByRole('button', { name: 'Iniciar prova (tela cheia)' }).click();

  // O teste lê o gabarito privado no banco só para controlar o resultado esperado.
  const correct = await withDb(async database => {
    const attempt = await database.collection('attempts').findOne({ _id: new ObjectId(attemptId) });
    const questions = attempt?.privateExam?.questions as { id: string; kind: string; correctOptionId?: string }[];
    expect(questions.every(q => q.kind === 'analysis')).toBe(true);
    return new Map(questions.map(q => [q.id, q.correctOptionId!]));
  });

  const exam = page.getByRole('region', { name: `Questões da prova ${profile.title}` });
  await expect(exam.getByLabel('Progresso da prova')).toHaveText(`Questão 1 de ${correct.size}`);
  // Prova sem código: nada de editor, execução ou envio de arquivos.
  await expect(page.locator('[data-testid^="editor-"], .monaco-editor, input[type="file"]')).toHaveCount(0);
  for (let number = 1; number <= correct.size; number++) {
    const question = exam.locator('li.question-item').first();
    const questionId = (await question.locator('input[type="radio"]').first().getAttribute('name'))!.replace('answer-', '');
    if (mode !== 'reprovar') await question.locator(`[id="answer-${questionId}-${correct.get(questionId)}"]`).check();
    // A justificativa vira material da entrevista; a marca de falha derruba o provedor simulado.
    const marker = mode === 'falha-infra' ? ` ${INFRA_FAILURE}` : mode === 'reprocessar' ? ` ${INFRA_FAILURE_ONCE}` : '';
    await question.getByLabel(/Justificativa da quest/).fill(number === 1
      ? `Comparei os identificadores para remover duplicatas.${marker}`
      : `Justificativa ${number}: validei a alternativa pela evidência do enunciado.`);
    if (number === 1 && mode === 'aprovar') await shot(page, `${tag}-01-desafio`);
    if (number < correct.size) await exam.getByRole('button', { name: 'Próxima questão' }).click();
  }
  await shot(page, `${tag}-02-prova-respondida`);
  await exam.getByRole('button', { name: 'Enviar prova final' }).click();
  await expect(page).toHaveURL(new RegExp(`/tentativas/${attemptId}/defesa$`), { timeout: 60_000 });
  await expect(page.getByRole('button', { name: 'Começar resposta 1' })).toBeVisible();
  return attemptId;
}

/** Substitui a entrevista por voz (projetos *-voz) por uma rubrica com nota máxima na defesa. */
async function recordDefense(attemptId: string) {
  await withDb(async database => {
    const id = new ObjectId(attemptId);
    await expect.poll(() => database.collection('submissions').countDocuments({ attemptId: id })).toBe(1);
    const criteria = ['entendimento', 'decisoes', 'coerencia'].map(item => ({
      id: item, justification: 'A fala sintética explica uma decisão da entrega.', quote: 'Comparei os identificadores', score: 5,
    }));
    await database.collection('submissions').updateOne({ attemptId: id }, { $set: {
      defenseEvaluation: { criteria, points: 15, model: 'e2e-mock', promptVersion: 'rubrica-defesa-v1', evaluatedAt: new Date() },
    } });
  });
}

const count = (collection: string, attemptId: string) =>
  withDb(database => database.collection(collection).countDocuments({ attemptId: new ObjectId(attemptId) }));

const INFRA_TEXT = 'A correção por IA não foi concluída por uma falha da plataforma. Suas respostas foram preservadas, sem reprovação e sem gastar outra tentativa.';

for (const profile of PROFILES) {
  test.describe(`F12: jornada completa ${profile.title}`, () => {
    test.beforeEach(async () => {
      test.setTimeout(180_000);
      // O orçamento global de correções A7 (20 chamadas) é do produto; cada cenário começa com ele zerado.
      await withDb(database => database.collection('aiBudget').deleteMany({}));
    });

    test('aprovação: prova, defesa, decisão e certificado emitido automaticamente', async ({ page }) => {
      const attemptId = await takeExam(page, profile, 'aprovar');
      await shot(page, `${profile.id}-aprovar-03-entrevista`);
      await page.goto(`/tentativas/${attemptId}/desafio`);
      await expect(page.getByRole('region', { name: 'Correção da prova' }).getByText('Questões de análise: 50 de 50')).toBeVisible();
      await recordDefense(attemptId);

      await page.goto(`/tentativas/${attemptId}/resultado`);
      await expect(page.getByRole('heading', { name: 'Resultado final: Aprovada' })).toBeVisible({ timeout: 30_000 });
      const link = page.getByRole('link', { name: 'Ver certificado' });
      await expect(link).toBeVisible();
      await expect(page.getByRole('button', { name: 'Emitir certificado' })).toHaveCount(0);
      await shot(page, `${profile.id}-aprovar-04-resultado`);
      await link.click();
      await expect(page.getByTestId('credential-status')).toHaveText('Credencial válida');
      await shot(page, `${profile.id}-aprovar-05-certificado`);
      expect(await count('credentials', attemptId)).toBe(1);
    });

    test('reprovação: decisão registrada sem certificado', async ({ page }) => {
      const attemptId = await takeExam(page, profile, 'reprovar');
      await recordDefense(attemptId);
      await page.goto(`/tentativas/${attemptId}/resultado`);
      await expect(page.getByRole('heading', { name: 'Resultado final: Reprovada' })).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole('heading', { name: 'Seu certificado' })).toHaveCount(0);
      await expect(page.getByRole('region', { name: 'Contestar decisão' })).toBeVisible();
      await shot(page, `${profile.id}-reprovar-04-resultado`);
      expect(await count('decisions', attemptId)).toBe(1);
      expect(await count('credentials', attemptId)).toBe(0);
    });

    test('falha de infra da IA: respostas preservadas, sem reprovação e sem certificado', async ({ page }) => {
      const attemptId = await takeExam(page, profile, 'falha-infra');
      await page.goto(`/tentativas/${attemptId}/desafio`);
      await expect(page.getByText(INFRA_TEXT)).toBeVisible();
      await shot(page, `${profile.id}-falha-infra-03-correcao`);
      await recordDefense(attemptId);

      await page.goto(`/tentativas/${attemptId}/resultado`);
      await expect(page.getByRole('heading', { name: 'Decisão pendente' })).toBeVisible();
      await shot(page, `${profile.id}-falha-infra-04-resultado`);
      expect((await page.request.post(`/tentativas/${attemptId}/decisao`)).status()).toBe(409);
      expect(await count('decisions', attemptId)).toBe(0);
      expect(await count('credentials', attemptId)).toBe(0);
    });

    test('falha de infra da IA: reprocessar a correção libera a decisão e o certificado', async ({ page }) => {
      const attemptId = await takeExam(page, profile, 'reprocessar');
      await recordDefense(attemptId);
      await page.goto(`/tentativas/${attemptId}/desafio`);
      await expect(page.getByText(INFRA_TEXT)).toBeVisible();
      await page.getByRole('button', { name: 'Reprocessar correção' }).click();
      // Ao concluir, a decisão sai na hora e a tentativa deixa de estar "enviada": o aviso de falha some.
      await expect(page.getByText(INFRA_TEXT)).toHaveCount(0, { timeout: 30_000 });
      await page.goto(`/tentativas/${attemptId}/resultado`);
      await expect(page.getByRole('heading', { name: 'Resultado final: Aprovada' })).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole('link', { name: 'Ver certificado' })).toBeVisible();
      await shot(page, `${profile.id}-reprocessar-04-resultado`);
      expect(await count('decisions', attemptId)).toBe(1);
      expect(await count('credentials', attemptId)).toBe(1);
    });

    test('emissão duplicada: pedidos simultâneos geram um só certificado', async ({ page }) => {
      const attemptId = await takeExam(page, profile, 'aprovar');
      await recordDefense(attemptId);
      // Decisão e emissão disputadas ao mesmo tempo por vários pedidos do mesmo aluno.
      const responses = await Promise.all(Array.from({ length: 6 }, () => page.request.post(`/tentativas/${attemptId}/decisao`)));
      expect(responses.map(response => response.status())).toEqual(Array(6).fill(200));
      expect(await count('decisions', attemptId)).toBe(1);
      expect(await count('credentials', attemptId)).toBe(1);

      await page.goto(`/tentativas/${attemptId}/resultado`);
      await expect(page.getByRole('heading', { name: 'Resultado final: Aprovada' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Ver certificado' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Emitir certificado' })).toHaveCount(0);
      // Releituras depois da emissão também não criam outra credencial.
      await Promise.all([page.reload(), page.request.post(`/tentativas/${attemptId}/decisao`)]);
      expect(await count('credentials', attemptId)).toBe(1);
    });
  });
}
