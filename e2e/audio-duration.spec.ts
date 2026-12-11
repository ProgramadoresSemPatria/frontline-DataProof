import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { MongoClient, ObjectId } from 'mongodb';
import { CONSENT_VERSION } from '../src/domain/integrity';

test('servidor recusa resposta maior que 75 segundos sem consumir a pergunta', async ({ page }) => {
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill('Duração');
  await page.getByLabel('E-mail').fill(`duracao-${randomBytes(4).toString('hex')}@example.test`);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  const attemptId = new ObjectId(new URL(page.url()).pathname.split('/').pop());
  const client = await new MongoClient(process.env.MONGODB_URI!).connect();
  try {
    const database = client.db(process.env.MONGODB_DB);
    const attempt = await database.collection('attempts').findOne({ _id: attemptId });
    await database.collection('attempts').updateOne({ _id: attemptId }, { $set: { state: 'submitted', active: false, submittedAt: new Date(), consent: { version: CONSENT_VERSION, acceptedAt: new Date() } } });
    await database.collection('submissions').insertOne({ attemptId, userId: attempt!.userId, createdAt: new Date(),
      interviewQuestions: { questions: [{ questionId: 'q1', text: 'Explique a entrega.', quote: 'linha' }, { questionId: 'q2', text: 'Como validou?', quote: 'outra linha' }] } });
    const audio = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=8000:cl=mono', '-t', '77', '-c:a', 'libopus', '-b:a', '8k', '-f', 'ogg', 'pipe:1'], { maxBuffer: 5 * 1024 * 1024 });
    const result = await page.request.post(`/tentativas/${attemptId}/defesa/transcricao`, {
      multipart: { questionIndex: '0', audio: { name: 'resposta.ogg', mimeType: 'audio/ogg', buffer: audio } },
    });
    expect(result.status()).toBe(409);
    expect(await result.text()).toContain('ultrapassou 75 segundos');
    expect(await database.collection('defenseAnswers').countDocuments({ attemptId })).toBe(0);
  } finally { await client.close(); }
});
