import { randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { MongoClient } from 'mongodb';
import { E2E_DB_NAME } from '../playwright.config';
import type { GeneratedExam } from '../src/domain/question-generator';

test('indicadores ficam no admin e não alteram a jornada do candidato', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const email = `insights-${randomBytes(4).toString('hex')}@example.test`;
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill('Candidata Indicadores');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  // Dados sintéticos apenas no banco E2E, para comprovar os agregados preenchidos.
  const client = await new MongoClient(process.env.MONGODB_URI!).connect();
  try {
    const database = client.db(E2E_DB_NAME);
    const user = await database.collection('users').findOne({ email });
    const attempt = await database.collection('attempts').findOne({ userId: user!._id });
    const exam = attempt!.privateExam as GeneratedExam;
    const analysis = exam.questions.find((question) => question.kind === 'analysis');
    const practices = exam.questions.filter((question) => question.kind === 'practice');
    if (!analysis || practices.length < 2) throw new Error('Prova sintética incompleta.');
    await database.collection('attempts').updateOne({ _id: attempt!._id }, { $set: { candidateAnswers: [
      { kind: 'analysis', questionId: analysis.id, selectedOptionId: analysis.correctOptionId, justification: '' },
      ...practices.map((practice) => ({ kind: 'practice', questionId: practice.id, code: 'def solve(dados): return dados' })),
    ] } });
    await database.collection('aiCorrections').insertOne({
      _id: attempt!._id, userId: user!._id, status: 'completed', model: 'e2e-mock',
      promptVersion: 'e2e', createdAt: new Date(), updatedAt: new Date(),
      grade: { questionBankVersion: exam.questionBankVersion,
        rubricVersions: Object.fromEntries(practices.map((practice) => [practice.id, practice.rubric.version])),
        practice: practices.map((practice, index) => ({ questionId: practice.id,
          criteria: practice.rubric.criteria.map((criterion) => ({
            id: criterion.id, points: index === 0 ? 0 : criterion.maxPoints,
            justification: 'Caso sintético.', evidenceLine: index === 0 ? 0 : 1,
            evidence: index === 0 ? '' : 'def solve(dados): return dados',
          })),
        })),
      },
    });
  } finally {
    await client.close();
  }
  await page.goto('/admin/indicadores');
  await expect(page.getByRole('heading', { name: 'Indicadores das trilhas' })).toHaveCount(0);

  const admin = await (await browser.newContext()).newPage();
  await admin.goto('/entrar');
  await admin.getByLabel('E-mail').fill(process.env.E2E_ADMIN_EMAIL!);
  await admin.getByLabel('Senha').fill(process.env.E2E_ADMIN_PASSWORD!);
  await admin.getByRole('button', { name: 'Entrar' }).click();
  await expect(admin).toHaveURL(/\/admin$/);
  await admin.getByRole('link', { name: 'Indicadores das trilhas' }).click();
  await expect(admin.getByRole('heading', { name: 'Indicadores das trilhas' })).toBeVisible();
  await expect(admin.getByRole('region', { name: 'Trilhas iniciadas' }).getByText(/Data Engineer/)).toBeVisible();
  await expect(admin.getByText(/Provas com correção completa na amostra:/)).toBeVisible();
  await expect(admin.getByRole('region', { name: 'Resultados por candidato' }).getByText(email)).toBeVisible();
  await admin.screenshot({ path: `e2e/screenshots/${test.info().project.name}-admin-indicadores.png`, fullPage: true });
  await admin.waitForTimeout(10_000);
  await admin.close();
});
