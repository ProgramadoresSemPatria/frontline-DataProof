import { expect, test, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { MongoClient, ObjectId, type Db } from 'mongodb';
import type { AiCorrectionDoc, AttemptDoc, DecisionDoc, SubmissionDoc } from '../src/server/db';
import { completeCheckIn } from './checkin';

test.skip(process.env.E2E_OPENAI_LIVE === '1', 'Este teste usa o provedor simulado.');

const transcript = 'Removi os pedidos repetidos pela chave do pedido e comparei a receita antes e depois da limpeza.';
const shot = (page: Page, screen: string) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-${test.info().titlePath.at(-1)?.split(':')[0]}-${screen}.png`, fullPage: true, animations: 'disabled' });
const profiles = ['data-engineer', 'full-stack', 'ai-engineer'] as const;

async function verifyCertificate(page: Page, database: Db, base: string, attemptId: ObjectId) {
  // A aprovação emite o certificado automaticamente (F1); o resultado já mostra o link.
  await expect(page.getByRole('button', { name: 'Emitir certificado' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Ver certificado' }).click();
  await expect(page).toHaveURL(/\/verify\/[a-f0-9]{24}$/);
  await expect(page.getByTestId('credential-status')).toHaveText('Credencial válida');
  await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible();
  const certificatePath = new URL(page.url()).pathname;
  const saved = await database.collection('credentials').findOne({ attemptId });
  expect(certificatePath).toBe(`/verify/${saved?._id.toHexString()}`);
  expect(saved?.credential.proof.proofValue).toMatch(/^z/);
  await shot(page, 'certificado-da-tentativa');
  await page.goto(`${base}/resultado`);
  const openCertificate = page.getByRole('link', { name: 'Ver certificado' });
  await expect(openCertificate).toHaveAttribute('href', certificatePath);
  await openCertificate.click();
  await expect(page.getByTestId('credential-status')).toHaveText('Credencial válida');
  expect(await database.collection('credentials').countDocuments({ attemptId })).toBe(1);
}

async function verifyFailingAttempt(page: Page, database: Db, attempt: AttemptDoc, correction: AiCorrectionDoc) {
  // Reaproveita somente o contexto sintético para testar o outro resultado sem repetir a gravação.
  const submissions = database.collection<SubmissionDoc>('submissions');
  const completedDefense = await submissions.findOne({ attemptId: attempt._id, source: 'exam' });
  if (!completedDefense?.defenseEvaluation || !correction.grade) throw new Error('Fixture sem as duas avaliações.');
  const attemptId = new ObjectId();
  await database.collection<AttemptDoc>('attempts').insertOne({ ...attempt, _id: attemptId, active: false });
  await submissions.insertOne({ ...completedDefense, _id: attemptId, attemptId });
  await database.collection<AiCorrectionDoc>('aiCorrections').insertOne({ ...correction, _id: attemptId,
    grade: { ...correction.grade, functionalityPoints: 24 } });
  const base = `/tentativas/${attemptId}`;
  const posts = await Promise.all([page.request.post(`${base}/decisao`), page.request.post(`${base}/decisao`)]);
  for (const post of posts) expect(post.status(), await post.text()).toBe(200);
  const [first, second] = await Promise.all(posts.map(post => post.json()));
  expect(first).toEqual(second);
  expect(first.decision).toMatchObject({ model: 'regra-servidor', outcome: 'reprovar' });
  expect(await database.collection('decisions').countDocuments({ attemptId })).toBe(1);
  await page.goto(`${base}/resultado`);
  await expect(page.getByRole('heading', { name: /Reprovada$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Emitir certificado' })).toHaveCount(0);
  expect(await database.collection('credentials').countDocuments({ attemptId })).toBe(0);
  await shot(page, 'resultado-reprovado');
}

for (const profile of profiles) test(`${profile}: percorre a prova só com justificativas, a entrevista, aprovação, reprovação e certificado`, async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill('Entrevista por voz');
  await page.getByLabel('E-mail').fill(`voz-${randomBytes(4).toString('hex')}@example.test`);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
  await page.locator(`[data-track="${profile}"]`).getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  const attemptId = new ObjectId(new URL(page.url()).pathname.split('/').pop());

  const client = await new MongoClient(process.env.MONGODB_URI!).connect();
  try {
    const database = client.db(process.env.MONGODB_DB);
    const base = `/tentativas/${attemptId}`;
    await page.goto(`${base}/defesa`);
    await expect(page.getByText('Envie a prova final antes de iniciar a entrevista.')).toBeVisible();
    await page.goto(`${base}/desafio`);
    await page.getByLabel(/Li e aceito/).check();
    await page.getByRole('button', { name: 'Aceitar e continuar' }).click();
    await completeCheckIn(page);
    await page.getByRole('button', { name: 'Iniciar prova (tela cheia)' }).click();
    await page.getByRole('radio').nth(1).check();
    await page.getByRole('textbox', { name: /Justificativa da questão/ }).first().fill('Comparei o lote por loja para checar a receita diária.');
    const questionCount = await page.getByRole('progressbar', { name: 'Progresso das questões' }).getAttribute('max');
    for (let index = 1; index < Number(questionCount); index++) {
      await page.getByRole('button', { name: 'Próxima questão' }).click();
    }
    await page.getByRole('button', { name: 'Enviar prova final' }).click();
    await expect(page).toHaveURL(new RegExp(`${base}/defesa$`));
    await expect(page.getByRole('button', { name: 'Começar resposta 1' })).toBeVisible();
    await expect.poll(async () => (await database.collection('attempts').findOne({ _id: attemptId }))?.state).toBe('submitted');

    // Simula uma prova já enviada que foi feita com o termo anterior à entrevista.
    await database.collection('attempts').updateOne({ _id: attemptId }, { $set: { 'consent.version': 'lgpd-2026-12-v2' } });
    await page.goto(`${base}/defesa`);
    await expect(page.getByRole('heading', { name: 'Antes de usar o microfone' })).toBeVisible();
    await shot(page, 'consentimento-entrevista');
    await page.getByRole('checkbox', { name: /aceito o uso das minhas respostas/ }).check();
    await page.getByRole('button', { name: 'Aceitar e abrir entrevista' }).click();
    await expect(page.getByRole('button', { name: 'Começar resposta 1' })).toBeVisible();
    const linked = await database.collection('submissions').findOne({ attemptId, source: 'exam' });
    expect(linked?._id.equals(attemptId)).toBe(true);
    expect(linked?.evaluation).toBeUndefined();
    expect(await database.collection('submissions').countDocuments({ attemptId })).toBe(1);
    const attempt = await database.collection<AttemptDoc>('attempts').findOne({ _id: attemptId });
    const corrections = database.collection<AiCorrectionDoc>('aiCorrections');
    await expect.poll(async () => (await corrections.findOne({ _id: attemptId }))?.status).toBe('completed');
    const correction = await corrections.findOne({ _id: attemptId });
    if (!attempt || !correction?.grade) throw new Error('A correção sintética da prova não foi registrada.');
    await corrections.updateOne({ _id: attemptId }, { $set: { status: 'pending' } });

    let firstResponseLost = false;
    await page.route(`**${base}/defesa/transcricao`, async route => {
      if (firstResponseLost || route.request().method() !== 'POST') return route.continue();
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      firstResponseLost = true;
      await route.abort('connectionreset');
    });
    await page.clock.install();
    for (let index = 1; index <= 3; index++) {
      await page.getByRole('button', { name: `Começar resposta ${index}` }).click();
      // O WAV do microfone falso tem 7 s; o fluxo grava por 75 s no relógio da página.
      await page.waitForTimeout(8_000);
      await page.clock.fastForward(76_000);
      await expect(page.locator('.defense-chat-student').filter({ hasText: transcript })).toHaveCount(index, { timeout: 20_000 });
      if (index === 1) {
        expect(firstResponseLost).toBe(true);
        await expect(page.getByRole('button', { name: 'Começar resposta 2' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Reenviar a mesma gravação' })).toHaveCount(0);
      }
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
    await shot(page, 'defesa-chat-voz');
    await page.getByRole('link', { name: /Ver resultado e revisão humana/ }).click();
    await expect(page).toHaveURL(new RegExp(`${base}/resultado$`));
    await expect(page.getByText('Aguardando a correção da prova.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Emitir certificado' })).toHaveCount(0);
    const decisions = database.collection<DecisionDoc>('decisions');
    expect(await decisions.countDocuments({ attemptId })).toBe(0);
    await shot(page, 'resultado-aguardando-correcao');

    // 39,75 + 9 = 48,75 de 65 pontos representa exatamente o corte de 75 em 100.
    await corrections.updateOne({ _id: attemptId }, { $set: { status: 'completed',
      'grade.functionalityPoints': 39.75 } });
    await page.clock.fastForward(15_000);
    await expect(page.getByRole('heading', { name: /Aprovada$/ })).toBeVisible({ timeout: 20_000 });
    const decision = await decisions.findOne({ attemptId });
    expect(decision?.submissionId.equals(attemptId)).toBe(true);
    expect(decision?.decision).toMatchObject({ model: 'regra-servidor', outcome: 'aprovar' });
    expect(decision?.score).toMatchObject({ total: 75, points: { functionality: 39.75, defense: 9 } });
    await shot(page, 'resultado-aprovado');
    await verifyCertificate(page, database, base, attemptId);
    await verifyFailingAttempt(page, database, attempt, correction);
  } finally { await client.close(); }
});
