import { expect, test, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { MongoClient, ObjectId } from 'mongodb';

const unique = () => randomBytes(4).toString('hex');
const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-${name}.png`, fullPage: true });

async function signUp(page: Page, name: string) {
  const email = `${name.toLowerCase().replace(/\s+/g, '-')}-${unique()}@example.test`;
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill(name);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
  return email;
}

test('aluno desclassificado contesta e admin revisa a contestação', async ({ page, browser }) => {
  await signUp(page, 'Candidata F6');
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  const attemptId = new ObjectId(new URL(page.url()).pathname.split('/').pop());

  const client = await new MongoClient(process.env.MONGODB_URI!).connect();
  try {
    const database = client.db(process.env.MONGODB_DB);
    await database.collection('attempts').updateOne(
      { _id: attemptId },
      {
        $set: {
          state: 'disqualified',
          active: false,
          disqualification: { reason: 'trocou_aba', at: new Date(), eventId: new ObjectId() },
        },
      },
    );
  } finally { await client.close(); }

  await page.goto(`/tentativas/${attemptId}/desafio`);
  await expect(page.getByRole('heading', { name: 'Tentativa desclassificada' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Contestar desclassificação' })).toBeVisible();
  await shot(page, 'f6-desclassificada-form');

  await page.getByLabel('Motivo da contestação').fill('Uma notificação do antivírus tirou o foco da janela durante a prova.');
  await page.getByRole('button', { name: 'Enviar contestação' }).click();
  await expect(page.getByRole('heading', { name: 'Contestação em revisão' })).toBeVisible();
  await shot(page, 'f6-contestacao-enviada');

  const appealClient = await new MongoClient(process.env.MONGODB_URI!).connect();
  const appeal = await appealClient.db(process.env.MONGODB_DB).collection('appeals').findOne({ attemptId, kind: 'disqualification' });
  await appealClient.close();
  if (!appeal) throw new Error('Contestação de desclassificação não persistida.');

  const admin = await (await browser.newContext()).newPage();
  const adminEmail = await signUp(admin, 'Admin F6');
  const dbClient = await new MongoClient(process.env.MONGODB_URI!).connect();
  try { await dbClient.db(process.env.MONGODB_DB).collection('users').updateOne({ email: adminEmail }, { $set: { role: 'admin' } }); }
  finally { await dbClient.close(); }

  await admin.goto('/admin/contestacoes');
  await expect(admin.getByText('Desclassificação por integridade:')).toBeVisible();
  await admin.locator(`a[href="/admin/contestacoes/${appeal._id}"]`).click();
  await expect(admin.getByRole('heading', { name: 'Desclassificação por integridade' })).toBeVisible();
  await expect(admin.getByLabel('Resultado após revisão').locator('option[value="aprovar"]')).toHaveCount(0);
  await shot(admin, 'f6-admin-revisao');

  await admin.getByLabel('Resultado após revisão').selectOption('nova_tentativa');
  await admin.getByLabel('Justificativa').fill('Os registros de integridade confirmam interrupção pontual sem indício de cola; nova tentativa autorizada.');
  await admin.getByRole('button', { name: 'Registrar revisão humana' }).click();
  await expect(admin.getByRole('heading', { name: 'Revisão concluída: Autorizar nova tentativa' })).toBeVisible();
  await admin.context().close();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Resultado após revisão humana: Nova tentativa autorizada' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Iniciar nova tentativa' })).toBeVisible();
  await shot(page, 'f6-resultado-revisado');
});
