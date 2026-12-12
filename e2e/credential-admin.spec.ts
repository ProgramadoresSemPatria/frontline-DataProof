import { expect, test, type Page } from '@playwright/test';
import { gunzipSync } from 'node:zlib';
import { MongoClient, ObjectId } from 'mongodb';
import { SignJWT } from 'jose';

// O primeiro acesso após subir o servidor pode levar mais que os 30 s padrão do Playwright.
test.setTimeout(90_000);

async function session(page: Page, userId: ObjectId, role: 'admin' | 'student') {
  const token = await new SignJWT({ role, name: 'Teste' }).setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId.toHexString()).setIssuedAt().setExpirationTime('1h')
    .sign(new TextEncoder().encode(process.env.SESSION_SECRET!));
  await page.context().clearCookies();
  await page.context().addCookies([{ name: 'dp_session', value: token, url: 'http://127.0.0.1:3100', httpOnly: true, sameSite: 'Lax' }]);
}

test('admin vê e revoga credencial; aluno não acessa', async ({ page }) => {
  const client = await new MongoClient(process.env.MONGODB_URI!).connect();
  const database = client.db(process.env.MONGODB_DB ?? 'dataproof_e2e');
  const credentials = database.collection('credentials');
  const users = database.collection('users');
  try {
    // Apenas registros sintéticos deste teste, no banco E2E isolado.
    await credentials.deleteMany({ policyVersion: 'teste' });
    const admin = await users.findOne({ email: process.env.E2E_ADMIN_EMAIL! });
    expect(admin?.role).toBe('admin');
    await session(page, admin!._id, 'admin');
    await page.goto('/admin/credenciais', { timeout: 90_000 });
    await expect(page.getByRole('heading', { name: 'Credenciais emitidas' })).toBeVisible();
    await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-credenciais-lista.png`, fullPage: true });

    const id = new ObjectId();
    const attemptId = new ObjectId();
    await credentials.insertOne({ _id: id, attemptId, userId: new ObjectId(),
      credential: { id: `https://example.test/credentials/${id}`, proof: { proofValue: 'z-teste' } },
      publicKey: { id: 'https://example.test/keys/teste', publicKeyMultibase: 'z-teste' },
      policyVersion: 'teste', status: 'active', createdAt: new Date(), statusListIndex: 42 });
    await page.reload();
    const card = page.getByRole('region', { name: `Credencial ${id}` });
    await expect(card.getByText('Ativa', { exact: true })).toBeVisible();
    await expect(card.getByText(`Tentativa: ${attemptId}`)).toBeVisible();
    await expect(card.getByRole('link', { name: 'Abrir verificação pública' })).toHaveAttribute('href', `/verify/${id}`);
    await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-credenciais-ativa.png`, fullPage: true });

    await card.getByLabel('Motivo da revogação').fill('Fraude comprovada durante revisão humana.');
    await card.getByRole('button', { name: 'Revogar credencial' }).click();
    await expect(card.getByText('Revogada', { exact: true })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Revogar credencial' })).toHaveCount(0);
    await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-credenciais-revogada.png`, fullPage: true });
    const saved = await credentials.findOne({ _id: id });
    expect(saved?.status).toBe('revoked');
    expect(saved?.revocationReason).toBe('Fraude comprovada durante revisão humana.');
    expect(saved?.revokedAt).toBeInstanceOf(Date);
    expect(saved?.credential.proof.proofValue).toBe('z-teste');
    expect(saved?.publicKey.publicKeyMultibase).toBe('z-teste');

    // A lista de status portátil acende o bit do índice revogado e continua assinada.
    const list = await page.request.get('/status/dataproof');
    expect(list.ok()).toBe(true);
    const document = await list.json() as { credentialSubject: { encodedList: string } };
    const bits = gunzipSync(Buffer.from(document.credentialSubject.encodedList.slice(1), 'base64url'));
    expect(bits[42 >> 3] & (1 << (42 & 7))).not.toBe(0);

    const studentId = new ObjectId();
    await users.insertOne({ _id: studentId, email: `aluno-cred-${id}@example.test`, name: 'Aluno',
      passwordHash: '', role: 'student', createdAt: new Date() });
    await session(page, studentId, 'student');
    await page.goto('/admin/credenciais');
    await expect(page).toHaveURL(/\/trilhas$/);
  } finally {
    await client.close();
  }
});
