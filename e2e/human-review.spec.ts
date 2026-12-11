import { expect, test, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { MongoClient, ObjectId } from 'mongodb';

const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-${name}.png`, fullPage: true });

async function signUp(page: Page, label: string) {
  const email = `${label}-${randomBytes(4).toString('hex')}@example.test`;
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill(label);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
  return email;
}

test('revisão humana reabre defesa quando as duas falas expiram antes do acompanhamento', async ({ page, browser }) => {
  await signUp(page, 'revisao');
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  const attemptId = new ObjectId(new URL(page.url()).pathname.split('/').pop());
  const client = await new MongoClient(process.env.MONGODB_URI!).connect();
  const database = client.db(process.env.MONGODB_DB);
  try {
    const attempt = await database.collection('attempts').findOne({ _id: attemptId });
    await database.collection('attempts').updateOne({ _id: attemptId }, { $set: {
      state: 'submitted', active: false, submittedAt: new Date(), defenseAnsweredIndices: [0, 1], consent: { version: (await import('../src/domain/integrity')).CONSENT_VERSION, acceptedAt: new Date() },
    } });
    const submissionId = new ObjectId();
    await database.collection('submissions').insertOne({
      _id: submissionId, attemptId, userId: attempt!.userId, createdAt: new Date(),
      interviewQuestions: { questions: [
        { questionId: 'q1', text: 'Por que removeu duplicatas?', quote: 'linha-1' },
        { questionId: 'q2', text: 'Como validou a receita?', quote: 'linha-2' },
      ] },
      followupQuestion: { questionId: 'acompanhamento', text: 'Como testou a linha-1?', quote: 'Resposta antiga 0', deliveryQuote: 'linha-1' },
      followupGeneratedAt: new Date(Date.now() - 8 * 86_400_000),
    });
    await database.collection('defenseAnswers').insertMany([0, 1].map(questionIndex => ({
      _id: new ObjectId(), submissionId, attemptId, userId: attempt!.userId, questionIndex,
      status: 'complete', transcript: `Resposta antiga ${questionIndex}`,
      createdAt: new Date(Date.now() - 8 * 86_400_000), expiresAt: new Date(Date.now() - 86_400_000),
    })));
    const expiredProgress = await page.request.get(`/tentativas/${attemptId}/defesa/transcricao`);
    expect(expiredProgress.status()).toBe(200);
    expect((await expiredProgress.json()).transcripts).toEqual([]);

    await page.goto(`/tentativas/${attemptId}/resultado`);
    await expect(page.getByRole('button', { name: 'Solicitar revisão humana' })).toBeVisible();
    await shot(page, '28-defesa-expirada-pedido');
    await page.getByRole('button', { name: 'Solicitar revisão humana' }).click();
    await expect(page.getByText('Seu pedido está em revisão humana.')).toBeVisible();
    await shot(page, '29-defesa-revisao-pendente');
    const requests = await database.collection('appeals').find({ attemptId }).toArray();
    expect(requests).toHaveLength(1);
    expect(requests[0].kind).toBe('expired_defense');
    expect(await database.collection('decisions').countDocuments({ attemptId })).toBe(0);

    const other = await (await browser.newContext()).newPage();
    await signUp(other, 'outra-revisao');
    await other.goto(`/tentativas/${attemptId}/resultado`);
    await expect(other.getByText('Página não encontrada')).toBeVisible();
    await other.context().close();

    const admin = await (await browser.newContext()).newPage();
    const adminEmail = await signUp(admin, 'admin-revisao');
    await database.collection('users').updateOne({ email: adminEmail }, { $set: { role: 'admin' } });
    await admin.goto('/admin/contestacoes');
    await expect(admin.locator(`a[href="/admin/contestacoes/${requests[0]._id}"]`)).toBeVisible();
    await shot(admin, '30-admin-defesa-expirada-fila');
    await admin.locator(`a[href="/admin/contestacoes/${requests[0]._id}"]`).click();
    await expect(admin.getByRole('heading', { name: 'Defesa sem avaliação' })).toBeVisible();
    await admin.getByLabel('Resultado após revisão').selectOption('nova_defesa');
    await shot(admin, '31-admin-defesa-expirada-revisao');
    await admin.getByLabel('Justificativa').fill('As transcrições expiraram antes da avaliação. Autorizo novas respostas para concluir a defesa.');
    await admin.getByRole('button', { name: 'Registrar revisão humana' }).click();
    await expect(admin.getByRole('heading', { name: 'Revisão concluída: Nova defesa autorizada' })).toBeVisible();
    await admin.reload();
    await expect(admin.getByRole('heading', { name: 'Revisão concluída: Nova defesa autorizada' })).toBeVisible();
    await shot(admin, '32-admin-defesa-reaberta');
    await admin.context().close();

    await page.reload();
    await expect(page.getByRole('link', { name: 'Responder novamente' })).toBeVisible();
    await shot(page, '33-defesa-reaberta-resultado');
    await page.getByRole('link', { name: 'Responder novamente' }).click();
    await expect(page.getByRole('button', { name: 'Começar resposta 1' })).toBeVisible();
    await expect(page.getByText('Resposta antiga 0')).toHaveCount(0);
    expect((await (await page.request.get(`/tentativas/${attemptId}/defesa/transcricao`)).json()).followupQuestion).toBeNull();
    await shot(page, '34-defesa-reaberta-primeira');
    expect((await database.collection('attempts').findOne({ _id: attemptId }))?.defenseAnsweredIndices).toEqual([]);
    expect(await database.collection('decisions').countDocuments({ attemptId })).toBe(0);
  } finally { await client.close(); }
});
