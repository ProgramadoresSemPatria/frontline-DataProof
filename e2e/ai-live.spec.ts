import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { MongoClient, ObjectId } from 'mongodb';
import { CONSENT_VERSION } from '../src/domain/integrity';

test.skip(process.env.E2E_OPENAI_LIVE !== '1', 'Requer E2E_OPENAI_LIVE=1 para usar o provedor real.');
// O provedor real pode passar de 30 s na primeira geração; o limite do teste precisa cobrir a espera da interface.
test.setTimeout(180_000);

test('gera perguntas e avalia defesa com o modelo real usando dados sintéticos', async ({ page }) => {
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill('Prova IA');
  await page.getByLabel('E-mail').fill(`ia-${randomBytes(4).toString('hex')}@example.test`);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  const attemptId = new ObjectId(new URL(page.url()).pathname.split('/').pop());
  const client = await new MongoClient(process.env.MONGODB_URI!).connect();
  const database = client.db(process.env.MONGODB_DB);
  try {
    const attempt = await database.collection('attempts').findOne({ _id: attemptId });
    await database.collection('attempts').updateOne({ _id: attemptId }, { $set: { state: 'submitted', active: false, submittedAt: new Date(), consent: { version: CONSENT_VERSION, acceptedAt: new Date() } } });
    const submissionId = new ObjectId();
    await database.collection('submissions').insertOne({
      _id: submissionId, attemptId, userId: attempt!.userId, sizes: {}, evaluatorVersion: 'teste', createdAt: new Date(),
      excerpts: [
        { file: 'clean', text: 'pedido-17,loja-B,2026-12-01,2,1200' },
        { file: 'dailyRevenue', text: '2026-12-01,loja-B,2400,1' },
      ],
      evaluation: { functionality: 1, critical: [], criteria: [
        { id: 'deduplicacao', label: 'Deduplicação', weight: 1, passed: true, score: 1, evidence: 'Sem registros duplicados' },
        { id: 'receita', label: 'Receita diária', weight: 1, passed: true, score: 1, evidence: 'Total por loja e data confere' },
      ] },
    });
    await page.goto(`/tentativas/${attemptId}/defesa`);
    await expect(page.getByRole('button', { name: 'Começar resposta 1' })).toBeVisible({ timeout: 45_000 });
    const submission = await database.collection('submissions').findOne({ _id: submissionId });
    expect(submission?.interviewQuestions?.questions).toHaveLength(2);
    for (const question of submission!.interviewQuestions.questions) {
      expect(submission!.excerpts.some((item: { text: string }) => item.text.includes(question.quote))).toBe(true);
    }
    const transcripts = [
      'Removi duplicatas usando a chave pedido-17 para não contar a mesma venda duas vezes. Conferi a primeira execução e a reexecução.',
      'Somei a receita por loja e data. Na loja-B em 2026-12-01, conferi o total 2400 e comparei com a saída da reexecução.',
    ];
    await database.collection('defenseAnswers').insertMany(transcripts.map((transcript, questionIndex) => ({
      _id: new ObjectId(), submissionId, attemptId, userId: attempt!.userId, questionIndex,
      status: 'complete', transcript, createdAt: new Date(), expiresAt: new Date(Date.now() + 7 * 86_400_000),
    })));
    await database.collection('attempts').updateOne({ _id: attemptId }, { $set: { defenseAnsweredIndices: [0, 1] } });
    const followupResponse = await page.request.post(`/tentativas/${attemptId}/defesa/acompanhamento`);
    expect(followupResponse.status(), await followupResponse.text()).toBe(200);
    const followup = await followupResponse.json();
    expect(transcripts.some(text => text.includes(followup.quote))).toBe(true);
    expect((await database.collection('submissions').findOne({ _id: submissionId }))?.followupQuestion).toEqual(followup);
    const finalTranscript = 'Conferi o pedido-17 após a limpeza e comparei o total por loja com a reexecução.';
    transcripts.push(finalTranscript);
    await database.collection('defenseAnswers').insertOne({
      _id: new ObjectId(), submissionId, attemptId, userId: attempt!.userId, questionIndex: 2,
      status: 'complete', transcript: finalTranscript, createdAt: new Date(), expiresAt: new Date(Date.now() + 7 * 86_400_000),
    });
    await database.collection('attempts').updateOne({ _id: attemptId }, { $addToSet: { defenseAnsweredIndices: 2 } });
    const response = await page.request.post(`/tentativas/${attemptId}/defesa/avaliacao`);
    expect(response.status(), await response.text()).toBe(200);
    const evaluation = await response.json();
    expect(evaluation.criteria).toHaveLength(3);
    expect(evaluation.points).toBeGreaterThanOrEqual(0);
    expect(evaluation.points).toBeLessThanOrEqual(15);
    for (const criterion of evaluation.criteria) {
      expect(transcripts.some(text => text.includes(criterion.quote))).toBe(true);
    }
  } finally { await client.close(); }
});

test('transcreve áudio de fala sintética pelo provedor real', async ({ page }) => {
  const audio = execFileSync('ffmpeg', [
    '-loglevel', 'error', '-i', 'e2e/fixtures/defesa-fala-sintetica.wav',
    '-c:a', 'libopus', '-f', 'webm', 'pipe:1',
  ]);
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill('Prova Áudio');
  await page.getByLabel('E-mail').fill(`audio-${randomBytes(4).toString('hex')}@example.test`);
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
    await database.collection('attempts').updateOne({ _id: attemptId }, { $set: { state: 'submitted', active: false, submittedAt: new Date(), consent: { version: CONSENT_VERSION, acceptedAt: new Date() } } });
    await database.collection('submissions').insertOne({
      _id: new ObjectId(), attemptId, userId: attempt!.userId, createdAt: new Date(),
      interviewQuestions: { questions: [
        { questionId: 'q1', text: 'Por que você removeu duplicatas pela chave do pedido?', quote: 'pedido-17' },
        { questionId: 'q2', text: 'Como conferiu a receita por loja?', quote: 'loja-B' },
      ] },
    });
    const endpoint = `/tentativas/${attemptId}/defesa/transcricao`;
    const response = await page.request.post(endpoint, { multipart: {
      questionIndex: '0', audio: { name: 'resposta.webm', mimeType: 'audio/webm', buffer: audio },
    } });
    expect(response.status(), await response.text()).toBe(200);
    const body = await response.json();
    expect(typeof body.transcript).toBe('string');
    expect(body.transcript.length).toBeGreaterThan(0);
    const progress = await page.request.get(endpoint);
    expect((await progress.json()).completed).toEqual([0]);
  } finally { await client.close(); }
});
