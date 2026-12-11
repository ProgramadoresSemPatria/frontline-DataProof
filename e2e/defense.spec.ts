import { expect, test, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { MongoClient, ObjectId } from 'mongodb';
import { CONSENT_VERSION } from '../src/domain/integrity';

const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-${name}.png`, fullPage: true });

test('defesa grava três respostas em conversa sem pausa nem regravação', async ({ page }) => {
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
    await client.db(process.env.MONGODB_DB).collection('attempts').updateOne({ _id: attemptId }, { $set: { state: 'submitted', active: false, submittedAt: new Date(), consent: { version: CONSENT_VERSION, acceptedAt: new Date() } } });
    const attempt = await client.db(process.env.MONGODB_DB).collection('attempts').findOne({ _id: attemptId });
    await client.db(process.env.MONGODB_DB).collection('submissions').insertOne({
      attemptId, userId: attempt!.userId, createdAt: new Date(),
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
  await page.route('**/defesa/acompanhamento', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    questionId: 'acompanhamento', text: 'Você disse “Resposta 1”. Como conferiu a deduplicação?', quote: 'Resposta 1', deliveryQuote: 'id,loja,receita',
  }) }));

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
  await expect(page.getByText('Você disse “Resposta 1”. Como conferiu a deduplicação?')).toBeVisible();
  await page.getByRole('button', { name: 'Começar resposta 3' }).click();
  await expect(page.getByText('Gravando. O envio começa automaticamente ao fim do tempo.')).toBeVisible();
  await page.clock.fastForward(76_000);
  await expect(page.getByRole('heading', { name: 'Defesa concluída' })).toBeVisible();
  await expect(page.getByText('Avaliação registrada.')).toBeVisible();
  expect(sent).toBe(3);
  await shot(page, '20-defesa-concluida');
});

test('sair durante a gravação não envia uma resposta parcial', async ({ page }) => {
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill('Saída antecipada');
  await page.getByLabel('E-mail').fill(`saida-${randomBytes(4).toString('hex')}@example.test`);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  const attemptId = new ObjectId(new URL(page.url()).pathname.split('/').pop());
  const client = await new MongoClient(process.env.MONGODB_URI!).connect();
  try {
    const database = client.db(process.env.MONGODB_DB);
    await database.collection('attempts').updateOne({ _id: attemptId }, { $set: { state: 'submitted', active: false, submittedAt: new Date(), consent: { version: CONSENT_VERSION, acceptedAt: new Date() } } });
    const attempt = await database.collection('attempts').findOne({ _id: attemptId });
    await database.collection('submissions').insertOne({
      attemptId, userId: attempt!.userId, createdAt: new Date(),
      interviewQuestions: { questions: [
        { questionId: 'q1', text: 'Explique a limpeza dos dados.', quote: 'id,loja,receita' },
        { questionId: 'q2', text: 'Explique a soma diária.', quote: 'loja,data,total' },
      ] },
    });
  } finally { await client.close(); }

  let uploads = 0;
  await page.route('**/defesa/transcricao', route => {
    uploads++;
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{"transcript":"parcial"}' });
  });
  await page.goto(`/tentativas/${attemptId}/defesa`);
  await page.getByRole('button', { name: 'Começar resposta 1' }).click();
  await expect(page.getByText('Gravando. O envio começa automaticamente ao fim do tempo.')).toBeVisible();
  await shot(page, '23-defesa-gravando-antes-de-sair');
  await page.getByRole('link', { name: 'Trilhas' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
  await page.waitForTimeout(500);
  expect(uploads).toBe(0);
  await page.goto(`/tentativas/${attemptId}/defesa`);
  await expect(page.getByRole('button', { name: 'Começar resposta 1' })).toBeVisible();
  await shot(page, '24-defesa-sem-resposta-parcial');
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
    await database.collection('attempts').updateOne({ _id: attemptId }, { $set: { state: 'submitted', active: false, submittedAt: new Date(), consent: { version: CONSENT_VERSION, acceptedAt: new Date() } } });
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
  expect(await earlyEvaluation.text()).toContain('Entrega e perguntas necessárias');
  const earlyDecision = await page.request.post(`/tentativas/${attemptId}/decisao`);
  expect(earlyDecision.status()).toBe(409);
  expect(await earlyDecision.text()).toContain('Revisão de qualidade técnica ainda não concluída');
  await page.goto(`/tentativas/${attemptId}/defesa`);
  await expect(page.getByRole('button', { name: 'Começar resposta 2' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Começar resposta 1' })).toHaveCount(0);
  await shot(page, '21-defesa-retomada');
});

test('recupera resposta salva sem marcador e sinaliza avaliação após expiração', async ({ page }) => {
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill('Recuperação');
  await page.getByLabel('E-mail').fill(`recuperacao-${randomBytes(4).toString('hex')}@example.test`);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  const attemptId = new ObjectId(new URL(page.url()).pathname.split('/').pop());
  const client = await new MongoClient(process.env.MONGODB_URI!).connect();
  try {
    const database = client.db(process.env.MONGODB_DB);
    await database.collection('attempts').updateOne({ _id: attemptId }, { $set: { state: 'submitted', active: false, submittedAt: new Date(), consent: { version: CONSENT_VERSION, acceptedAt: new Date() } } });
    const attempt = await database.collection('attempts').findOne({ _id: attemptId });
    const submissionId = new ObjectId();
    await database.collection('submissions').insertOne({
      _id: submissionId, attemptId, userId: attempt!.userId, createdAt: new Date(),
      excerpts: [{ file: 'clean', text: 'pedido-17,loja-B,2026-12-01' }],
      evaluation: { criteria: [], functionality: 1, critical: [] },
      interviewQuestions: { questions: [
        { questionId: 'q1', text: 'Por que você removeu registros repetidos pela chave id?', quote: 'pedido-17' },
        { questionId: 'q2', text: 'Como você testaria a soma diária por loja?', quote: 'loja-B' },
      ] },
      followupQuestion: { questionId: 'acompanhamento', text: 'Como você verificou o pedido-17 na reexecução?', quote: 'Resposta recuperada', deliveryQuote: 'pedido-17' },
    });
    await database.collection('defenseAnswers').insertOne({
      submissionId, attemptId, userId: attempt!.userId, questionIndex: 0, status: 'complete', transcript: 'Resposta recuperada.',
      createdAt: new Date(), expiresAt: new Date(Date.now() + 7 * 86_400_000),
    });
    const recovered = await page.request.post(`/tentativas/${attemptId}/defesa/transcricao`, {
      multipart: { questionIndex: '0', audio: { name: 'resposta.ogg', mimeType: 'audio/ogg', buffer: Buffer.from('OggSdummy') } },
    });
    expect(recovered.status()).toBe(200);
    expect((await recovered.json()).transcript).toBe('Resposta recuperada.');
    expect((await database.collection('attempts').findOne({ _id: attemptId }))?.defenseAnsweredIndices).toEqual([0]);
    await database.collection('attempts').updateOne({ _id: attemptId }, { $addToSet: { defenseAnsweredIndices: { $each: [1, 2] } } });
    await database.collection('defenseAnswers').deleteOne({ attemptId, questionIndex: 0 });
  } finally { await client.close(); }
  const evaluation = await page.request.post(`/tentativas/${attemptId}/defesa/avaliacao`);
  expect(evaluation.status()).toBe(409);
  expect(await evaluation.text()).toContain('transcrições expiraram');
  await page.goto(`/tentativas/${attemptId}/defesa`);
  await expect(page.getByRole('alert').filter({ hasText: 'Solicite revisão humana' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tentar avaliação novamente' })).toHaveCount(0);
  await shot(page, '22-defesa-transcricao-expirada');
});

test('outra conta não consulta nem envia transcrição da tentativa', async ({ page, browser }) => {
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill('Titular da defesa');
  await page.getByLabel('E-mail').fill(`titular-${randomBytes(4).toString('hex')}@example.test`);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  const attemptId = new URL(page.url()).pathname.split('/').pop();

  const other = await (await browser.newContext()).newPage();
  try {
    await other.goto('/cadastro');
    await other.getByLabel('Nome').fill('Outra conta');
    await other.getByLabel('E-mail').fill(`outra-defesa-${randomBytes(4).toString('hex')}@example.test`);
    await other.getByLabel('Senha').fill('senha-de-teste-123');
    await other.getByRole('button', { name: 'Criar conta' }).click();
    await expect(other).toHaveURL(/\/trilhas$/);
    const endpoint = `/tentativas/${attemptId}/defesa/transcricao`;
    expect((await other.request.get(endpoint)).status()).toBe(404);
    expect((await other.request.post(endpoint, {
      multipart: { questionIndex: '0', audio: { name: 'resposta.ogg', mimeType: 'audio/ogg', buffer: Buffer.from('OggSdummy') } },
    })).status()).toBe(404);
    await shot(other, '25-isolamento-transcricao');
  } finally { await other.context().close(); }
});
