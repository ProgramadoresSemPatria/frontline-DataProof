import { expect, test, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { MongoClient, ObjectId } from 'mongodb';

const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-${name}.png`, fullPage: true });

test('defesa grava duas respostas sem pausa nem regravação', async ({ page }) => {
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill('Defesa');
  await page.getByLabel('E-mail').fill(`defesa-${randomBytes(4).toString('hex')}@example.test`);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  const attemptId = new ObjectId(new URL(page.url()).pathname.split('/').pop());

  // Dados sintéticos: testa a interface sem consumir a API de IA nem transcrição.
  const client = await new MongoClient(process.env.MONGODB_URI!).connect();
  try {
    await client.db(process.env.MONGODB_DB).collection('submissions').insertOne({
      attemptId, userId: new ObjectId(), createdAt: new Date(),
      interviewQuestions: { questions: [
        { questionId: 'q1', text: 'Por que você removeu registros repetidos pela chave id?', quote: 'id,loja,receita' },
        { questionId: 'q2', text: 'Como você testaria a soma diária por loja?', quote: 'loja,data,total' },
      ] },
    });
  } finally { await client.close(); }

  let sent = 0;
  await page.route('**/defesa/transcricao', async route => {
    const body = route.request().postDataBuffer();
    expect(route.request().method()).toBe('POST');
    expect(body?.length).toBeGreaterThan(100);
    expect(body?.toString()).toContain(`name="questionIndex"\r\n\r\n${sent}`);
    sent++;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ transcript: `Resposta ${sent} transcrita` }) });
  });
  await page.route('**/defesa/avaliacao', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));

  await page.goto(`/tentativas/${attemptId}/defesa`);
  await expect(page.getByText('Por que você removeu registros repetidos pela chave id?')).toBeVisible();
  await shot(page, '18-defesa-primeira-pergunta');
  await page.clock.install();
  await page.getByRole('button', { name: 'Começar resposta 1' }).click();
  await expect(page.getByText('Gravando. O envio começa automaticamente ao fim do tempo.')).toBeVisible();
  await expect(page.getByRole('button', { name: /pausar|regravar/i })).toHaveCount(0);
  await page.clock.fastForward(76_000);
  await expect(page.getByText('Como você testaria a soma diária por loja?')).toBeVisible();
  await shot(page, '19-defesa-segunda-pergunta');
  await page.getByRole('button', { name: 'Começar resposta 2' }).click();
  await expect(page.getByText('Gravando. O envio começa automaticamente ao fim do tempo.')).toBeVisible();
  await page.clock.fastForward(76_000);
  await expect(page.getByRole('heading', { name: 'Defesa concluída' })).toBeVisible();
  await expect(page.getByText('Avaliação registrada.')).toBeVisible();
  expect(sent).toBe(2);
  await shot(page, '20-defesa-concluida');
});

test('transcrição retoma resposta salva e bloqueia novo áudio para o mesmo índice', async ({ page }) => {
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill('Retomada');
  await page.getByLabel('E-mail').fill(`retomada-${randomBytes(4).toString('hex')}@example.test`);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  const attemptId = new ObjectId(new URL(page.url()).pathname.split('/').pop());
  const client = await new MongoClient(process.env.MONGODB_URI!).connect();
  try {
    const database = client.db(process.env.MONGODB_DB);
    const attempt = await database.collection('attempts').findOne({ _id: attemptId });
    const submissionId = new ObjectId();
    await database.collection('submissions').insertOne({
      _id: submissionId, attemptId, userId: attempt!.userId, createdAt: new Date(),
      excerpts: [{ file: 'clean', text: 'pedido-17,loja-B,2026-12-01' }],
      evaluation: { criteria: [{ id: 'deduplicacao', label: 'Deduplicação', passed: true, score: 1, evidence: 'Sem duplicatas' }], functionality: 1, critical: [] },
      interviewQuestions: { questions: [
        { questionId: 'q1', text: 'Por que você removeu registros repetidos pela chave id?', quote: 'id,loja,receita' },
        { questionId: 'q2', text: 'Como você testaria a soma diária por loja?', quote: 'loja,data,total' },
      ] },
    });
    await database.collection('defenseAnswers').insertOne({
      submissionId, attemptId, userId: attempt!.userId, questionIndex: 0, status: 'complete', transcript: 'Expliquei a deduplicação.',
      createdAt: new Date(), expiresAt: new Date(Date.now() + 7 * 86_400_000),
    });
    await database.collection('attempts').updateOne({ _id: attemptId }, { $addToSet: { defenseAnsweredIndices: 0 } });
  } finally { await client.close(); }

  const endpoint = `/tentativas/${attemptId}/defesa/transcricao`;
  const progress = await page.request.get(endpoint);
  expect(progress.ok()).toBe(true);
  expect((await progress.json()).completed).toEqual([0]);
  const repeated = await page.request.post(endpoint, {
    multipart: { questionIndex: '0', audio: { name: 'resposta.ogg', mimeType: 'audio/ogg', buffer: Buffer.from('OggSdummy') } },
  });
  expect(repeated.status()).toBe(409);
  const earlyEvaluation = await page.request.post(`/tentativas/${attemptId}/defesa/avaliacao`);
  expect(earlyEvaluation.status()).toBe(409);
  expect(await earlyEvaluation.text()).toContain('Responda às duas perguntas');
  const earlyDecision = await page.request.post(`/tentativas/${attemptId}/decisao`);
  expect(earlyDecision.status()).toBe(409);
  expect(await earlyDecision.text()).toContain('Política de nota ainda não aprovada');
  await page.goto(`/tentativas/${attemptId}/defesa`);
  await expect(page.getByRole('button', { name: 'Começar resposta 2' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Começar resposta 1' })).toHaveCount(0);
  await shot(page, '21-defesa-retomada');
});
