import { expect, test, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { MongoClient, ObjectId } from 'mongodb';

const unique = () => randomBytes(4).toString('hex');
const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-${name}.png`, fullPage: true });

async function signUp(page: Page, name: string) {
  const email = `${name.toLowerCase().replace(/\s+/g, '-')}-${unique()}@example.test`;
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill(name);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
  return email;
}

test('anulação, contestação e revisão humana com acesso isolado', async ({ page, browser }) => {
  await signUp(page, 'Candidata');
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  const attemptId = new ObjectId(new URL(page.url()).pathname.split('/').pop());
  await page.goto(`/tentativas/${attemptId}/resultado`);
  await expect(page.getByRole('heading', { name: 'Decisão pendente' })).toBeVisible();
  await shot(page, '22-resultado-pendente');
  const client = await new MongoClient(process.env.MONGODB_URI!).connect();
  try {
    const database = client.db(process.env.MONGODB_DB);
    const attempt = await database.collection('attempts').findOne({ _id: attemptId });
    await database.collection('decisions').insertOne({
      _id: new ObjectId(), attemptId, submissionId: new ObjectId(), userId: attempt!.userId,
      decision: { outcome: 'anular', reason: 'Dois rostos apareceram durante a prova.',
        evidence: [{ type: 'dois_rostos', detail: 'Dois rostos no alerta às 10h.' }],
        confidence: 0.9, model: 'modelo-de-teste', promptVersion: 'decisao-v1' },
      score: { total: 75, points: { functionality: 40, quality: 10, defense: 10 }, maxPoints: 80,
        passed: true, reasons: [], policyVersion: 'teste', policyStatus: 'approved' },
      signals: ['dois_rostos'], integrityIndex: 75, createdAt: new Date(),
    });
  } finally { await client.close(); }

  await page.goto(`/tentativas/${attemptId}/resultado`);
  await expect(page.getByRole('heading', { name: 'Decisão da IA: Anulada' })).toBeVisible();
  await shot(page, '22-resultado-anulado');
  await page.getByLabel('Motivo da contestação').fill('A segunda pessoa apareceu apenas ao fundo, fora da minha mesa de prova.');
  await page.getByRole('button', { name: 'Enviar contestação' }).click();
  await expect(page.getByRole('heading', { name: 'Contestação em revisão' })).toBeVisible();
  await shot(page, '23-contestacao-enviada');
  const appealClient = await new MongoClient(process.env.MONGODB_URI!).connect();
  const appeal = await appealClient.db(process.env.MONGODB_DB).collection('appeals').findOne({ attemptId });
  await appealClient.close();
  if (!appeal) throw new Error('Contestação não persistida.');

  const other = await (await browser.newContext()).newPage();
  await signUp(other, 'Outra');
  await other.goto(`/tentativas/${attemptId}/resultado`);
  await expect(other.getByText('Página não encontrada')).toBeVisible();
  await other.goto('/admin/contestacoes');
  await expect(other).toHaveURL(/\/trilhas$/);
  await other.context().close();

  const admin = await (await browser.newContext()).newPage();
  const adminEmail = await signUp(admin, 'Admin');
  const dbClient = await new MongoClient(process.env.MONGODB_URI!).connect();
  try { await dbClient.db(process.env.MONGODB_DB).collection('users').updateOne({ email: adminEmail }, { $set: { role: 'admin' } }); }
  finally { await dbClient.close(); }
  await admin.goto('/admin/contestacoes');
  await expect(admin.getByRole('heading', { name: 'Contestações para revisão' })).toBeVisible();
  await shot(admin, '24-admin-fila');
  await admin.locator(`a[href="/admin/contestacoes/${appeal._id}"]`).click();
  await expect(admin.getByRole('heading', { name: 'Revisão humana' })).toBeVisible();
  await shot(admin, '24-admin-revisao');
  await admin.getByLabel('Resultado após revisão').selectOption('aprovar');
  await admin.getByLabel('Justificativa').fill('Revisei as evidências e confirmei que a segunda pessoa não participou da prova.');
  await admin.getByRole('button', { name: 'Registrar revisão humana' }).click();
  await expect(admin.getByRole('heading', { name: 'Revisão concluída: Aprovar' })).toBeVisible();
  await shot(admin, '25-admin-revisao-concluida');
  await admin.context().close();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Resultado após revisão humana: Aprovada' })).toBeVisible();
  await shot(page, '26-resultado-revisado');
});

test('revisão não oferece aprovação quando a nota falhou', async ({ page, browser }) => {
  await signUp(page, 'Nota baixa');
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  const attemptId = new ObjectId(new URL(page.url()).pathname.split('/').pop());
  const admin = await (await browser.newContext()).newPage();
  const adminEmail = await signUp(admin, 'Admin');
  const client = await new MongoClient(process.env.MONGODB_URI!).connect();
  const appealId = new ObjectId();
  try {
    const database = client.db(process.env.MONGODB_DB);
    const attempt = await database.collection('attempts').findOne({ _id: attemptId });
    const decisionId = new ObjectId();
    await database.collection('users').updateOne({ email: adminEmail }, { $set: { role: 'admin' } });
    await database.collection('decisions').insertOne({
      _id: decisionId, attemptId, submissionId: new ObjectId(), userId: attempt!.userId,
      decision: { outcome: 'reprovar', reason: 'Nota insuficiente no desafio.', evidence: [],
        confidence: 0.9, model: 'modelo-de-teste', promptVersion: 'decisao-v1' },
      score: { total: 45, points: { functionality: 30, quality: 5, defense: 1 }, maxPoints: 80,
        passed: false, reasons: ['Nota abaixo do corte'], policyVersion: 'teste', policyStatus: 'approved' },
      signals: [], integrityIndex: 100, createdAt: new Date(),
    });
    await database.collection('appeals').insertOne({ _id: appealId, decisionId, attemptId,
      userId: attempt!.userId, reason: 'Peço revisão humana da avaliação final da minha tentativa.', createdAt: new Date() });
  } finally { await client.close(); }

  await admin.goto(`/admin/contestacoes/${appealId}`);
  await expect(admin.getByText('Esta revisão não pode aprovar a tentativa.')).toBeVisible();
  await expect(admin.getByLabel('Resultado após revisão').locator('option[value="aprovar"]')).toHaveCount(0);
  await shot(admin, '24-admin-nota-reprovada');
  await admin.context().close();
});
