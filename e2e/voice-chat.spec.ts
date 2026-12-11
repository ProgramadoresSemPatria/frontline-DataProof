import { expect, test, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { MongoClient, ObjectId } from 'mongodb';
import { CONSENT_VERSION } from '../src/domain/integrity';

test.skip(Boolean(process.env.OPENAI_API_KEY), 'Este teste usa o provedor sintético; a prova real está em ai-live.spec.ts.');

const transcript = 'Removi os pedidos repetidos pela chave do pedido e comparei a receita antes e depois da limpeza.';
const shot = (page: Page) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-defesa-chat-voz.png`, fullPage: true });

test('fala sintética percorre microfone, transcrição e conversa até a avaliação', async ({ page }) => {
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill('Entrevista por voz');
  await page.getByLabel('E-mail').fill(`voz-${randomBytes(4).toString('hex')}@example.test`);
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
    await database.collection('attempts').updateOne({ _id: attemptId }, { $set: { consent: { version: CONSENT_VERSION, acceptedAt: new Date() } } });
    await database.collection('submissions').insertOne({
      _id: new ObjectId(), attemptId, userId: attempt!.userId, sizes: {}, evaluatorVersion: 'e2e-voz', createdAt: new Date(),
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
      // O WAV do microfone falso tem 7 s; o fluxo grava por 75 s no relógio da página.
      await page.waitForTimeout(8_000);
      await page.clock.fastForward(76_000);
      await expect(page.locator('.defense-chat-student').filter({ hasText: transcript })).toHaveCount(index, { timeout: 20_000 });
      if (index === 2) {
        const followup = page.getByText(/Como verificou o efeito disso na receita da loja\?/);
        await expect(followup).toBeVisible();
        await page.reload();
        await expect(followup).toBeVisible();
        await expect(page.getByRole('button', { name: 'Começar resposta 3' })).toBeVisible();
      }
    }
    await expect(page.getByText('Avaliação registrada.')).toBeVisible({ timeout: 20_000 });
    const answers = await database.collection('defenseAnswers').find({ attemptId, status: 'complete' }).toArray();
    expect(answers).toHaveLength(3);
    expect(answers.every((answer) => answer.transcript === transcript)).toBe(true);
    await shot(page);
  } finally { await client.close(); }
});
