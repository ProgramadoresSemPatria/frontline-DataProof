import { expect, test, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { MongoClient, ObjectId } from 'mongodb';

const POLICY_VERSION = '2026-12-politica-aprovada-v1';
const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-${name}.png`, fullPage: true });

async function signUp(page: Page) {
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill('Candidata Aprovada');
  await page.getByLabel('E-mail').fill(`aprovada-${randomBytes(4).toString('hex')}@example.test`);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
}

async function startAttempt(page: Page) {
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  return new ObjectId(new URL(page.url()).pathname.split('/').pop());
}

/** Deixa a tentativa pronta para a decisão: enviada, com entrega e decisão persistidas. */
async function seedDecision(attemptId: ObjectId, passed: boolean) {
  const client = await new MongoClient(process.env.MONGODB_URI!).connect();
  try {
    const database = client.db(process.env.MONGODB_DB);
    const attempt = await database.collection('attempts').findOne({ _id: attemptId });
    if (!attempt) throw new Error('Tentativa não encontrada.');
    const now = new Date();
    await database.collection('attempts').updateOne({ _id: attemptId },
      { $set: { state: 'submitted', active: false, submittedAt: now, updatedAt: now } });
    const submissionId = new ObjectId();
    await database.collection('submissions').insertOne({
      _id: submissionId, attemptId, userId: attempt.userId, sizes: { csv: 0, codigo: 0 },
      evaluatorVersion: 'e2e', createdAt: now,
    });
    await database.collection('decisions').insertOne({
      _id: new ObjectId(), attemptId, submissionId, userId: attempt.userId,
      decision: { outcome: passed ? 'aprovar' : 'reprovar', reason: passed ? 'Prova e entrevista aprovadas.' : 'Nota insuficiente.',
        evidence: [], confidence: 0.9, model: 'modelo-de-teste', promptVersion: 'decisao-v1' },
      score: { total: passed ? 85 : 60, points: { functionality: 40, quality: 10, defense: 10 }, maxPoints: 80,
        passed, reasons: passed ? [] : ['Nota abaixo do corte'], policyVersion: POLICY_VERSION, policyStatus: 'approved' },
      signals: [], integrityIndex: 100, createdAt: now,
    });
  } finally { await client.close(); }
}

test('aprovação emite uma credencial assinada e reemitir devolve o mesmo identificador', async ({ page }) => {
  await signUp(page);
  const attemptId = await startAttempt(page);
  await seedDecision(attemptId, true);

  await page.goto(`/tentativas/${attemptId}/resultado`);
  await expect(page.getByRole('heading', { name: 'Seu certificado' })).toBeVisible();
  await shot(page, '27-certificado-elegivel');
  await page.getByRole('button', { name: 'Emitir certificado' }).click();

  await expect(page).toHaveURL(/\/verify\/[a-f0-9]{24}$/);
  const credentialId = new URL(page.url()).pathname.split('/').pop();
  await expect(page.getByTestId('credential-status')).toHaveText('Credencial válida');
  await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible();
  await shot(page, '27-certificado-emitido');

  // A chave pública do emissor é resolvível pela origem configurada.
  const issuer = await page.request.get('/issuers/dataproof');
  expect(issuer.ok()).toBe(true);
  const document = await issuer.json() as { id: string; assertionMethod: { id: string }[] };
  expect(document.id).toBe('https://example.test/issuers/dataproof');
  expect(document.assertionMethod).toHaveLength(1);

  await page.goto(`/tentativas/${attemptId}/resultado`);
  const link = page.getByRole('link', { name: 'Ver certificado' });
  await expect(link).toHaveAttribute('href', `/verify/${credentialId}`);
  await link.click();
  await expect(page).toHaveURL(new RegExp(`/verify/${credentialId}$`));
  await expect(page.getByTestId('credential-status')).toHaveText('Credencial válida');

  const client = await new MongoClient(process.env.MONGODB_URI!).connect();
  let issuedIndex = -1;
  try {
    const credentials = await client.db(process.env.MONGODB_DB).collection('credentials').find({ attemptId }).toArray();
    expect(credentials).toHaveLength(1);
    expect(credentials[0]._id.toHexString()).toBe(credentialId);
    expect(credentials[0].credential.proof.proofValue).toEqual(expect.any(String));
    expect(credentials[0].statusListIndex).toEqual(expect.any(Number));
    issuedIndex = credentials[0].statusListIndex;
    const entry = credentials[0].credential.credentialStatus;
    expect(entry).toMatchObject({ type: 'BitstringStatusListEntry', statusPurpose: 'revocation',
      statusListCredential: 'https://example.test/status/dataproof', statusListIndex: String(credentials[0].statusListIndex) });
  } finally { await client.close(); }

  // A lista de status portátil é publicada, assinada e traz o índice da credencial ainda zerado.
  const list = await page.request.get('/status/dataproof');
  expect(list.ok()).toBe(true);
  const statusList = await list.json() as { id: string; type: string[]; proof: { proofValue: string };
    credentialSubject: { statusPurpose: string; encodedList: string } };
  expect(statusList.id).toBe('https://example.test/status/dataproof');
  expect(statusList.type).toEqual(expect.arrayContaining(['VerifiableCredential', 'BitstringStatusListCredential']));
  expect(statusList.credentialSubject.statusPurpose).toBe('revocation');
  expect(statusList.proof.proofValue).toEqual(expect.any(String));
  const bits = gunzipSync(Buffer.from(statusList.credentialSubject.encodedList.slice(1), 'base64url'));
  expect(bits.length).toBe(16_384);
  expect(bits[issuedIndex >> 3] & (1 << (issuedIndex & 7))).toBe(0);
});

test('nota reprovada não oferece nem emite certificado', async ({ page }) => {
  await signUp(page);
  const attemptId = await startAttempt(page);
  await seedDecision(attemptId, false);

  await page.goto(`/tentativas/${attemptId}/resultado`);
  await expect(page.getByRole('heading', { name: 'Decisão da IA: Reprovada' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Seu certificado' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Emitir certificado' })).toHaveCount(0);
  await shot(page, '27-certificado-bloqueado');
});

test('decisão aprovada emite o certificado sem o aluno clicar em emitir', async ({ page }) => {
  await signUp(page);
  const attemptId = await startAttempt(page);
  await seedDecision(attemptId, true);

  // O fluxo da defesa chama a decisão no servidor; reler a decisão aprovada dispara a emissão automática.
  const response = await page.request.post(`/tentativas/${attemptId}/decisao`);
  expect(response.ok()).toBe(true);

  const client = await new MongoClient(process.env.MONGODB_URI!).connect();
  let credentialId = '';
  try {
    const credentials = await client.db(process.env.MONGODB_DB).collection('credentials').find({ attemptId }).toArray();
    expect(credentials).toHaveLength(1);
    expect(credentials[0].status).toBe('active');
    credentialId = credentials[0]._id.toHexString();
  } finally { await client.close(); }

  await page.goto(`/tentativas/${attemptId}/resultado`);
  await expect(page.getByRole('button', { name: 'Emitir certificado' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Ver certificado' })).toHaveAttribute('href', `/verify/${credentialId}`);
  await shot(page, '27-certificado-automatico');

  // Chamar de novo não duplica a credencial.
  expect((await page.request.post(`/tentativas/${attemptId}/decisao`)).ok()).toBe(true);
  const again = await new MongoClient(process.env.MONGODB_URI!).connect();
  try {
    expect(await again.db(process.env.MONGODB_DB).collection('credentials').countDocuments({ attemptId })).toBe(1);
  } finally { await again.close(); }
});
