import { expect, test } from '@playwright/test';
import { MongoClient, ObjectId } from 'mongodb';
import { SignJWT } from 'jose';
import { DEFAULT_POLICY } from '../src/domain/scoring';

test('só oferece emissão após envio final, decisão válida e revisão concluída', async ({ page }) => {
  const client = await new MongoClient(process.env.MONGODB_URI!).connect();
  const database = client.db(process.env.MONGODB_DB ?? 'dataproof_e2e');
  const userId = new ObjectId();
  const attemptId = new ObjectId();
  const submissionId = new ObjectId();
  const decisionId = new ObjectId();
  try {
    await database.collection('attempts').insertOne({ _id: attemptId, userId, trackId: 'data-engineer', trackVersion: 1,
      state: 'in_progress', active: true, createdAt: new Date(), updatedAt: new Date() });
    await database.collection('submissions').insertOne({ _id: submissionId, attemptId, userId, createdAt: new Date() });
    const token = await new SignJWT({ role: 'student', name: 'Aluno teste' }).setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId.toHexString()).setIssuedAt().setExpirationTime('1h')
      .sign(new TextEncoder().encode(process.env.SESSION_SECRET!));
    await page.context().addCookies([{ name: 'dp_session', value: token, url: 'http://127.0.0.1:3100', httpOnly: true, sameSite: 'Lax' }]);
    await page.goto(`/tentativas/${attemptId}`);
    await expect(page.getByRole('button', { name: 'Emitir certificado' })).toHaveCount(0);

    await database.collection('decisions').insertOne({ _id: decisionId, attemptId, submissionId, userId,
      decision: { outcome: 'aprovar', reason: 'Critérios atendidos pela tentativa.', evidence: [], confidence: 0.9,
        model: 'modelo-teste', promptVersion: 'teste' },
      score: { passed: true, policyStatus: 'approved', policyVersion: DEFAULT_POLICY.version, total: 90 },
      signals: [], integrityIndex: 100, createdAt: new Date() });
    await page.reload();
    await expect(page.getByRole('button', { name: 'Emitir certificado' })).toHaveCount(0);

    await database.collection('attempts').updateOne({ _id: attemptId }, { $set: { state: 'awaiting_review', active: false, submittedAt: new Date() } });
    await page.reload();
    await expect(page.getByRole('button', { name: 'Emitir certificado' })).toBeVisible();
    await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-emissao-aprovada.png`, fullPage: true });

    const appealId = new ObjectId();
    await database.collection('appeals').insertOne({ _id: appealId, attemptId, decisionId, userId,
      reason: 'Peço revisão da decisão com base nas respostas entregues.', createdAt: new Date() });
    await database.collection('decisions').updateOne({ _id: decisionId }, { $set: { 'decision.outcome': 'reprovar' } });
    await page.reload();
    await expect(page.getByRole('button', { name: 'Emitir certificado' })).toHaveCount(0);
    await database.collection('appeals').updateOne({ _id: appealId }, { $set: { review: {
      outcome: 'aprovar', reason: 'A revisão confirmou a aprovação da tentativa.', reviewerId: new ObjectId(), reviewedAt: new Date(),
    } } });
    await page.reload();
    await expect(page.getByRole('button', { name: 'Emitir certificado' })).toBeVisible();
  } finally {
    await client.close();
  }
});
