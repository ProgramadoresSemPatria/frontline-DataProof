import { expect, test, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { MongoClient, ObjectId } from 'mongodb';

const POLICY_VERSION = '2026-12-politica-sem-codigo-v2';
const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-${name}.png`, fullPage: true, animations: 'disabled' });

async function signUpAndStart(page: Page) {
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill('Candidata Estado');
  await page.getByLabel('E-mail').fill(`estado-${randomBytes(4).toString('hex')}@example.test`);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  return new ObjectId(new URL(page.url()).pathname.split('/').pop());
}

async function withDb<T>(run: (database: ReturnType<MongoClient['db']>) => Promise<T>) {
  const client = await new MongoClient(process.env.MONGODB_URI!).connect();
  try { return await run(client.db(process.env.MONGODB_DB)); } finally { await client.close(); }
}

/** Prova enviada com decisão persistida; o estado só muda quando o servidor relê a decisão. */
async function seedSubmittedWithDecision(attemptId: ObjectId, passed: boolean) {
  await withDb(async database => {
    const attempt = await database.collection('attempts').findOne({ _id: attemptId });
    const now = new Date();
    await database.collection('attempts').updateOne({ _id: attemptId }, { $set: { state: 'submitted', active: false, submittedAt: now, updatedAt: now } });
    const submissionId = new ObjectId();
    await database.collection('submissions').insertOne({ _id: submissionId, attemptId, userId: attempt!.userId, sizes: {},
      evaluatorVersion: 'e2e', createdAt: now });
    await database.collection('decisions').insertOne({ _id: new ObjectId(), attemptId, submissionId, userId: attempt!.userId, sizes: {},
      decision: { outcome: passed ? 'aprovar' : 'reprovar', reason: passed ? 'Prova e entrevista aprovadas.' : 'Nota insuficiente.',
        evidence: [], confidence: 1, model: 'regra-servidor', promptVersion: 'decisao-deterministica-v1' },
      score: { total: passed ? 85 : 60, points: { functionality: passed ? 45 : 30, defense: passed ? 12 : 9 }, maxPoints: 65,
        passed, reasons: passed ? [] : ['Nota abaixo do corte'], policyVersion: POLICY_VERSION, policyStatus: 'approved' },
      signals: [], integrityIndex: 100, createdAt: now });
  });
}

for (const [passed, label, state] of [[true, 'Aprovada', 'approved'], [false, 'Reprovada', 'failed']] as const) {
  test(`decisão ${label.toLowerCase()} aparece como estado final na trilha`, async ({ page }) => {
    const attemptId = await signUpAndStart(page);
    await seedSubmittedWithDecision(attemptId, passed);
    await page.goto(`/tentativas/${attemptId}`);
    await expect(page.locator('.attempt-status')).toHaveText('Entregue');

    expect((await page.request.post(`/tentativas/${attemptId}/decisao`)).ok()).toBe(true);
    // Reler a decisão é idempotente: o estado não muda de novo e a emissão não duplica.
    expect((await page.request.post(`/tentativas/${attemptId}/decisao`)).ok()).toBe(true);
    await withDb(async database => {
      expect((await database.collection('attempts').findOne({ _id: attemptId }))?.state).toBe(state);
      expect(await database.collection('credentials').countDocuments({ attemptId })).toBe(passed ? 1 : 0);
    });

    await page.goto(`/tentativas/${attemptId}`);
    await expect(page.locator('.attempt-status')).toHaveText(label);
    await expect(page.getByRole('heading', { name: `Tentativa ${label.toLowerCase()}` })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Abrir entrevista' })).toHaveCount(0);
    await shot(page, `40-trilha-${state}`);

    await page.getByRole('link', { name: /Ver resultado/ }).click();
    await expect(page.getByRole('heading', { name: `Resultado final: ${label}` })).toBeVisible();

    await page.goto('/trilhas');
    await expect(page.locator('.tracks-attempts li').filter({ has: page.locator(`a[href="/tentativas/${attemptId}"]`) })
      .locator('.tracks-attempt-state')).toHaveText(label);
    await shot(page, `40-trilhas-lista-${state}`);
  });
}
