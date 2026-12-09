import { expect, test } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { MongoClient, ObjectId } from 'mongodb';
import { actAsSeb } from './seb';

type Ev = { type: string };

// Câmera falsa com uma foto de duas pessoas fictícias (gerada por IA): prova que o limiar 0,75 ainda acha rostos reais.
test('foto com duas pessoas gera dois_rostos e foto, sem sem_rosto', async ({ page }) => {
  await actAsSeb(page);
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill('Dora');
  await page.getByLabel('E-mail').fill(`dora-${randomBytes(4).toString('hex')}@example.test`);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  const path = new URL(page.url()).pathname;
  await page.goto(`${path}/instrucoes`);
  await page.getByRole('link', { name: 'Iniciar prova' }).click();
  await page.getByLabel(/Li e aceito/).check();
  await page.getByRole('button', { name: 'Aceitar e continuar' }).click();
  await page.getByRole('button', { name: 'Iniciar prova (tela cheia)' }).click();
  await expect(page.getByLabel('Prévia da câmera')).toBeVisible();

  const events = async () => ((await (await page.request.get(`${path}/eventos`)).json()).events as Ev[]).map(e => e.type);
  await expect.poll(events, { timeout: 20_000 }).toContain('dois_rostos');
  await expect(page.getByText(/Mais de um rosto ·/)).toBeVisible({ timeout: 10_000 });
  expect(await events()).not.toContain('sem_rosto');

  // A foto do alerta só é visível ao admin; aqui conferimos direto no banco de E2E.
  const client = await new MongoClient(process.env.MONGODB_URI!).connect();
  try {
    const photos = client.db(process.env.MONGODB_DB).collection('integrityPhotos');
    const attemptId = new ObjectId(path.split('/').pop());
    await expect.poll(() => photos.countDocuments({ attemptId, type: 'dois_rostos' }), { timeout: 10_000 }).toBeGreaterThan(0);
  } finally { await client.close(); }
  await page.screenshot({ path: 'e2e/screenshots/desktop-dois-rostos-17-dois-rostos.png', fullPage: true });
});
