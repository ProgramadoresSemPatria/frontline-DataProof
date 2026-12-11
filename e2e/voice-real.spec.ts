import { randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { MongoClient, ObjectId } from 'mongodb';
import { CONSENT_VERSION } from '../src/domain/integrity';

test.skip(process.env.E2E_OPENAI_LIVE !== '1', 'Requer E2E_OPENAI_LIVE=1 para usar o provedor real.');
test.setTimeout(240_000);

test('voz no microfone falso percorre transcrição, acompanhamento e avaliação reais', async ({ page }) => {
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill('Defesa de teste');
  await page.getByLabel('E-mail').fill(`voz-real-${randomBytes(4).toString('hex')}@example.test`);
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
    await database.collection('attempts').updateOne({ _id: attemptId }, {
      $set: { state: 'submitted', active: false, submittedAt: new Date(), consent: { version: CONSENT_VERSION, acceptedAt: new Date() } },
    });
    const submissionId = new ObjectId();
    await database.collection('submissions').insertOne({
      _id: submissionId, attemptId, userId: attempt!.userId, sizes: {}, evaluatorVersion: 'e2e-voz-real', createdAt: new Date(),
      excerpts: [{ file: 'clean', text: 'pedido-17,loja-B,2026-12-01' }, { file: 'dailyRevenue', text: 'loja-B,2026-12-01,2400' }],
      evaluation: { functionality: 1, critical: [], criteria: [
        { id: 'deduplicacao', label: 'Deduplicação', weight: 1, passed: true, score: 1, evidence: 'Sem registros duplicados' },
      ] },
      interviewQuestions: { questions: [
        { questionId: 'q1', text: 'Por que removeu pedidos repetidos?', quote: 'pedido-17' },
        { questionId: 'q2', text: 'Como conferiu a receita da loja?', quote: 'loja-B' },
      ] },
    });

    await page.goto(`/tentativas/${attemptId}/defesa`);
    await page.clock.install();
    for (let index = 1; index <= 3; index++) {
      await page.getByRole('button', { name: `Começar resposta ${index}` }).click();
      // O arquivo WAV tem fala por 7 s; depois antecipamos o timer de 75 s da página.
      await page.waitForTimeout(8_000);
      await page.clock.fastForward(76_000);
      await expect(page.locator('.defense-chat-student')).toHaveCount(index, { timeout: 45_000 });
      if (index === 2) {
        await expect(page.getByRole('button', { name: 'Começar resposta 3' })).toBeVisible({ timeout: 45_000 });
        const answers = await database.collection('defenseAnswers').find({ attemptId, status: 'complete' }).toArray();
        const question = (await database.collection('submissions').findOne({ _id: submissionId }))?.followupQuestion;
        expect(question?.text).toBeTruthy();
        expect(answers.some(answer => answer.transcript?.includes(question.quote))).toBe(true);
        await expect(page.locator('.defense-chat-model').filter({ hasText: question.text })).toBeVisible();
      }
    }
    await expect(page.getByText('Avaliação registrada.')).toBeVisible({ timeout: 45_000 });
    const answers = await database.collection('defenseAnswers').find({ attemptId, status: 'complete' }).toArray();
    expect(answers).toHaveLength(3);
    expect(answers.every(answer => typeof answer.transcript === 'string' && answer.transcript.trim().length > 0)).toBe(true);
    const submission = await database.collection('submissions').findOne({ _id: submissionId });
    expect(submission?.defenseEvaluation?.criteria).toHaveLength(3);
    await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-defesa-chat-real.png`, fullPage: true });
  } finally { await client.close(); }
});
