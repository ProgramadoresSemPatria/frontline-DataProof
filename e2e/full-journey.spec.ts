import { expect, test, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { MongoClient, ObjectId } from 'mongodb';

/**
 * F12 (P23): jornada completa do Data Engineer até a decisão e o certificado.
 * A prova é feita pela interface e corrigida pelo mock da IA (e2e/mock-openai.cjs). A entrevista por voz
 * só roda nos projetos *-voz; aqui a rubrica da defesa é gravada no banco e a decisão é calculada pelo servidor.
 */
const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-40-jornada-${name}.png`, fullPage: true });
const INFRA_FAILURE = 'E2E_FALHA_INFRA';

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

type Mode = 'aprovar' | 'reprovar' | 'falha-infra';

/** Faz a prova do Data Engineer pela interface e envia; devolve o id da tentativa já na entrevista. */
async function takeDataEngineerExam(page: Page, mode: Mode) {
  await signUp(page, `Jornada ${mode}`);
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  const attemptId = new URL(page.url()).pathname.split('/').pop()!;
  await page.getByRole('link', { name: 'Abrir desafio' }).click();
  await page.getByRole('link', { name: 'Iniciar prova' }).click();
  await page.getByLabel(/Li e aceito/).check();
  await page.getByRole('button', { name: 'Aceitar e continuar' }).click();
  await page.getByRole('button', { name: 'Iniciar prova (tela cheia)' }).click();

  // O teste lê o gabarito privado no banco só para controlar o resultado esperado.
  const correct = await withDb(async database => {
    const attempt = await database.collection('attempts').findOne({ _id: new ObjectId(attemptId) });
    const questions = attempt?.privateExam?.questions as { id: string; kind: string; correctOptionId?: string }[];
    return new Map(questions.filter(q => q.kind === 'analysis').map(q => [q.id, q.correctOptionId!]));
  });

  const exam = page.getByRole('region', { name: 'Questões da prova Data Engineer' });
  await expect(exam.getByLabel('Progresso da prova')).toHaveText('Questão 1 de 8');
  for (let number = 1; number <= 8; number++) {
    const question = exam.locator('li.question-item').first();
    const editor = question.locator('[data-testid^="editor-"]');
    if (await editor.count()) {
      if (mode !== 'reprovar') {
        const questionId = (await editor.getAttribute('data-testid'))!.replace('editor-', '');
        const code = 'solve=lambda dados: dados';
        await editor.locator('.monaco-editor .view-lines').click({ position: { x: 2, y: 6 }, force: true });
        await editor.getByRole('textbox', { name: `Código da questão ${questionId}` }).focus();
        await page.keyboard.insertText(code);
        await expect.poll(async () => {
          const answers = JSON.parse(await exam.locator('input[name="candidateAnswers"]').inputValue()) as { questionId: string; code?: string }[];
          return answers.find(answer => answer.questionId === questionId)?.code;
        }).toBe(code);
      }
    } else {
      const questionId = (await question.locator('input[type="radio"]').first().getAttribute('name'))!.replace('answer-', '');
      if (mode !== 'reprovar') await question.locator(`[id="answer-${questionId}-${correct.get(questionId)}"]`).check();
      // A justificativa vira material da entrevista; a marca de falha derruba o provedor simulado.
      if (number <= 2) await question.getByLabel(/Justificativa da quest/).fill(number === 1 && mode === 'falha-infra'
        ? `Comparei os identificadores para remover duplicatas. ${INFRA_FAILURE}`
        : number === 1 ? 'Comparei os identificadores para remover duplicatas.' : 'Validei a receita agregada por loja e data.');
    }
    if (number < 8) await exam.getByRole('button', { name: 'Próxima questão' }).click();
  }
  await shot(page, `${mode}-01-prova-respondida`);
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

test.describe('F12: jornada completa Data Engineer', () => {
  test.beforeEach(() => test.setTimeout(180_000));

  test('aprovação: prova, defesa, decisão e certificado emitido automaticamente', async ({ page }) => {
    const attemptId = await takeDataEngineerExam(page, 'aprovar');
    await shot(page, 'aprovar-02-entrevista');
    await page.goto(`/tentativas/${attemptId}/desafio`);
    await expect(page.getByRole('region', { name: 'Correção da prova' }).getByText('Prática: 30 de 30')).toBeVisible();
    await recordDefense(attemptId);

    await page.goto(`/tentativas/${attemptId}/resultado`);
    await expect(page.getByRole('heading', { name: 'Resultado final: Aprovada' })).toBeVisible({ timeout: 30_000 });
    const link = page.getByRole('link', { name: 'Ver certificado' });
    await expect(link).toBeVisible();
    await expect(page.getByRole('button', { name: 'Emitir certificado' })).toHaveCount(0);
    await shot(page, 'aprovar-03-resultado');
    await link.click();
    await expect(page.getByTestId('credential-status')).toHaveText('Credencial válida');
    await shot(page, 'aprovar-04-certificado');
    expect(await count('credentials', attemptId)).toBe(1);
  });

  test('reprovação: decisão registrada sem certificado', async ({ page }) => {
    const attemptId = await takeDataEngineerExam(page, 'reprovar');
    await recordDefense(attemptId);
    await page.goto(`/tentativas/${attemptId}/resultado`);
    await expect(page.getByRole('heading', { name: 'Resultado final: Reprovada' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('heading', { name: 'Seu certificado' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Contestar decisão' })).toBeVisible();
    await shot(page, 'reprovar-03-resultado');
    expect(await count('decisions', attemptId)).toBe(1);
    expect(await count('credentials', attemptId)).toBe(0);
  });

  test('falha de infra da IA: respostas preservadas, sem reprovação e sem certificado', async ({ page }) => {
    const attemptId = await takeDataEngineerExam(page, 'falha-infra');
    await page.goto(`/tentativas/${attemptId}/desafio`);
    await expect(page.getByText('A correção por IA não foi concluída. Suas respostas foram preservadas para revisão, sem reprovação automática.')).toBeVisible();
    await shot(page, 'falha-infra-02-correcao');
    await recordDefense(attemptId);

    await page.goto(`/tentativas/${attemptId}/resultado`);
    await expect(page.getByRole('heading', { name: 'Decisão pendente' })).toBeVisible();
    await expect(page.getByText('A correção da prova ainda não foi concluída. Suas respostas foram preservadas.')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Consultar novamente' })).toBeVisible();
    await shot(page, 'falha-infra-03-resultado');
    expect((await page.request.post(`/tentativas/${attemptId}/decisao`)).status()).toBe(409);
    expect(await count('decisions', attemptId)).toBe(0);
    expect(await count('credentials', attemptId)).toBe(0);
  });

  test('emissão duplicada: pedidos simultâneos geram um só certificado', async ({ page }) => {
    const attemptId = await takeDataEngineerExam(page, 'aprovar');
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
    await shot(page, 'duplicada-03-resultado');
    // Releituras depois da emissão também não criam outra credencial.
    await Promise.all([page.reload(), page.request.post(`/tentativas/${attemptId}/decisao`)]);
    expect(await count('credentials', attemptId)).toBe(1);
  });

  // F4 (reprocessamento de infra) pendente: hoje a correção com erro não é refeita.
  test.fixme('falha de infra da IA: reprocessar a correção libera a decisão e o certificado', async () => {});
});

// F2 (defesa e decisão para outros perfis) pendente: só o Data Engineer tem entrevista e decisão.
for (const profile of ['Full Stack Engineer', 'AI Engineer']) {
  test.describe(`F12: jornada completa ${profile}`, () => {
    test.fixme('aprovação: prova, defesa, decisão e certificado', async () => {});
    test.fixme('reprovação: decisão sem certificado', async () => {});
    test.fixme('falha de infra da IA: respostas preservadas, sem reprovação', async () => {});
    test.fixme('emissão duplicada gera um só certificado', async () => {});
  });
}
