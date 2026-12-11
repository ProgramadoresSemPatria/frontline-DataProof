import { expect, test } from '@playwright/test';
import { MongoClient, ObjectId } from 'mongodb';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { CONSENT_VERSION } from '../src/domain/integrity';

test.skip(process.env.E2E_OPENAI_LIVE === '1', 'A contagem usa o provedor simulado.');

test('reserva por etapa evita gerações simultâneas e recupera reservas expiradas e falhas', async ({ page }) => {
  const id = new ObjectId();
  const calls = join(tmpdir(), `dataproof-int7-${id}.log`);
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill('Teste concorrente');
  await page.getByLabel('E-mail').fill(`int7-${id}@example.test`);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  const base = new URL(page.url()).pathname + '/defesa';
  const attemptId = new ObjectId(base.split('/')[2]);
  const transcript = 'Removi os pedidos repetidos pela chave do pedido e comparei a receita antes e depois da limpeza.';
  const client = await MongoClient.connect(process.env.MONGODB_URI!);
  try {
    const d = client.db(process.env.MONGODB_DB);
    const attempt = await d.collection('attempts').findOneAndUpdate({ _id: attemptId }, { $set: {
      state: 'submitted', active: false, submittedAt: new Date(), consent: { version: CONSENT_VERSION, acceptedAt: new Date() },
    } });
    const userId = attempt!.userId;
    await d.collection('submissions').insertOne({
      _id: id, attemptId, userId, source: 'exam', interviewCriteria: [], createdAt: new Date(),
      excerpts: [{ file: `int7-${id}`, text: 'Agrupei as vendas por loja.' }, { file: 'limpeza', text: 'Removi as duplicatas.' }],
      generationLeases: { interviewQuestions: { token: 'instância encerrada', expiresAt: new Date(0) } },
    });
    await Promise.all([page.request.get(base), page.request.get(base), page.request.get(base)]);
    expect((await d.collection('submissions').findOne({ _id: id }))?.interviewQuestions.questions).toHaveLength(2);
    const answers = d.collection('defenseAnswers');
    await answers.insertMany([0, 1, 2].map(questionIndex => ({ attemptId, submissionId: id, userId, questionIndex,
      status: 'complete', transcript: 'Fala diferente da esperada pelo provedor simulado.',
      createdAt: new Date(), expiresAt: new Date(Date.now() + 60_000) })));
    // A resposta recusada pelo provedor libera a reserva imediatamente.
    expect((await page.request.post(base + '/acompanhamento')).status()).toBe(500);
    expect((await d.collection('submissions').findOne({ _id: id }))?.generationLeases?.followupQuestion).toBeUndefined();
    await answers.updateMany({ submissionId: id }, { $set: { transcript } });
    for (const endpoint of ['acompanhamento', 'avaliacao']) {
      const posts = await Promise.all(Array.from({ length: 3 }, () => page.request.post(base + '/' + endpoint)));
      expect(posts.some(response => response.ok())).toBe(true);
      expect(posts.every(response => response.ok() || response.status() === 409)).toBe(true);
      expect((await page.request.post(base + '/' + endpoint)).ok()).toBe(true);
    }
    expect((await readFile(calls, 'utf8')).trim().split('\n')).toEqual([
      'interview_questions', 'defense_followup', 'defense_followup', 'defense_rubric',
    ]);
  } finally {
    await client.close();
    await rm(calls, { force: true });
  }
});
