import { expect, test } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { MongoClient, ObjectId } from 'mongodb';
import { CONSENT_VERSION } from '../src/domain/integrity';

test('a defesa espera envio em andamento e fecha entregas posteriores', async ({ page }) => {
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill('Corrida da defesa');
  await page.getByLabel('E-mail').fill(`corrida-${randomBytes(4).toString('hex')}@example.test`);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  const attemptId = new ObjectId(new URL(page.url()).pathname.split('/').pop());
  const client = await new MongoClient(process.env.MONGODB_URI!).connect();
  try {
    const d = client.db(process.env.MONGODB_DB);
    const attempt = await d.collection('attempts').findOne({ _id: attemptId });
    await d.collection('attempts').updateOne({ _id: attemptId }, { $set: {
      consent: { version: CONSENT_VERSION, acceptedAt: new Date() },
      examSession: { id: 'e2e', seenAt: new Date() },
      submissionReservation: { id: new ObjectId(), expiresAt: new Date(Date.now() + 120_000) },
    } });
    await d.collection('submissions').insertOne({ attemptId, userId: attempt!.userId, createdAt: new Date(),
      evaluatorVersion: 'e2e', sizes: {},
      evaluation: { functionality: 0, critical: [], criteria: [
        { id: 'esquema', label: 'Esquema', weight: 1, passed: false, score: 0, evidence: 'Dados sintéticos do teste.' },
      ] },
      interviewQuestions: { questions: [
        { questionId: 'q1', text: 'Como limpou os dados?', quote: 'pedido,loja' },
        { questionId: 'q2', text: 'Como calculou a receita?', quote: 'data,total' },
      ] },
    });

    await page.goto(`/tentativas/${attemptId}/defesa`);
    await expect(page.getByText(/Há um envio em andamento/)).toBeVisible();
    expect((await d.collection('attempts').findOne({ _id: attemptId }))?.defenseStartedAt).toBeUndefined();
    await d.collection('attempts').updateOne({ _id: attemptId }, { $unset: { submissionReservation: '' } });

    await page.reload();
    await expect(page.getByRole('button', { name: 'Começar resposta 1' })).toBeVisible();
    expect((await d.collection('attempts').findOne({ _id: attemptId }))?.defenseStartedAt).toBeInstanceOf(Date);
    await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-defesa-travada.png`, fullPage: true });

    await page.goto(`/tentativas/${attemptId}/desafio`);
    await page.getByRole('button', { name: 'Iniciar prova (tela cheia)' }).click();
    await expect(page.getByLabel('Execução 1: clean.csv')).toBeVisible();
    const emptyCsv = { name: 'vazio.csv', mimeType: 'text/csv', buffer: Buffer.from('coluna\nvalor\n') };
    for (const label of ['Execução 1: clean.csv', 'Execução 1: daily_revenue.csv', 'Reexecução: clean.csv', 'Reexecução: daily_revenue.csv']) {
      await page.getByLabel(label).setInputFiles(emptyCsv);
    }
    await page.getByRole('button', { name: 'Avaliar saídas' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'A defesa já começou' })).toBeVisible();
    expect(await d.collection('submissions').countDocuments({ attemptId })).toBe(1);
  } finally { await client.close(); }
});
