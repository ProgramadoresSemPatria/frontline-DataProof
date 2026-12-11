import { expect, test, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { MongoClient, ObjectId } from 'mongodb';

const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-${name}.png`, fullPage: true });
const uniq = () => randomBytes(4).toString('hex');

async function signUp(page: Page, name: string) {
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill(name);
  await page.getByLabel('E-mail').fill(`${name.toLowerCase()}-${uniq()}@example.test`);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
}

const eventTypes = async (page: Page, url: string) => Object.keys((await (await page.request.get(url)).json()).counts);

test('modo prova: consentimento, tela cheia, pausa, colar e sessão única', async ({ page }) => {
  await signUp(page, 'Aluna');
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  const desafio = `${new URL(page.url()).pathname}/desafio`;
  const eventsUrl = `${new URL(page.url()).pathname}/eventos`;
  await page.goto(desafio);

  // 1. Sem consentimento: nada de prova nem conteúdo.
  await expect(page.getByRole('region', { name: 'Consentimento' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Iniciar prova (tela cheia)' })).toHaveCount(0);
  await expect(page.getByText('Baixar vendas.csv')).toHaveCount(0);
  await shot(page, '10-consentimento');
  await page.getByLabel(/Li e aceito/).check();
  await page.getByRole('button', { name: 'Aceitar e continuar' }).click();
  const startBtn = page.getByRole('button', { name: 'Iniciar prova (tela cheia)' });
  await expect(startBtn).toBeVisible();
  // Um aceite da versão anterior não cobre a gravação de áudio da defesa.
  const client = await new MongoClient(process.env.MONGODB_URI!).connect();
  try {
    await client.db(process.env.MONGODB_DB).collection('attempts').updateOne(
      { _id: new ObjectId(new URL(page.url()).pathname.split('/')[2]) },
      { $set: { 'consent.version': 'lgpd-2026-12-v2' } },
    );
  } finally { await client.close(); }
  await page.reload();
  await expect(page.getByRole('region', { name: 'Consentimento' })).toBeVisible();
  await expect(page.getByText('Baixar vendas.csv')).toHaveCount(0);
  const oldProgress = await page.request.get(`${new URL(page.url()).pathname.replace('/desafio', '')}/defesa/transcricao`);
  expect(oldProgress.status()).toBe(404);
  await page.getByLabel(/Li e aceito/).check();
  await page.getByRole('button', { name: 'Aceitar e continuar' }).click();
  await expect(startBtn).toBeVisible();
  await expect(page.getByText('Baixar vendas.csv')).toHaveCount(0);
  // O servidor também recusa o lote sem a prova iniciada (o modo prova não é só visual).
  expect((await page.request.get(`${desafio}/lote`)).status()).toBe(404);

  // 2. Inicia em tela cheia.
  await startBtn.click();
  await page.getByText('Dados e entregas do desafio').click();
  await expect(page.getByText('Baixar vendas.csv')).toBeVisible();
  expect(await page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
  await expect(page.getByText(/Prova em andamento · eventos registrados: 0/)).toBeVisible();
  await shot(page, '11-prova');
  expect((await page.request.get(`${desafio}/lote`)).status()).toBe(200);

  // 3. Colar é bloqueado.
  const prevented = await page.evaluate(() => {
    const e = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
    document.querySelector('[data-exam-area] h3')!.dispatchEvent(e);
    return e.defaultPrevented;
  });
  expect(prevented).toBe(true);

  // 4. Sair da tela cheia pausa e esconde o conteúdo.
  await page.evaluate(() => document.exitFullscreen());
  await expect(page.getByRole('heading', { name: 'Prova pausada' })).toBeVisible();
  await expect(page.getByText('Baixar vendas.csv')).toHaveCount(0);
  await shot(page, '12-pausada');
  await page.getByRole('button', { name: 'Voltar para a tela cheia' }).click();
  await page.getByText('Dados e entregas do desafio').click();
  await expect(page.getByText('Baixar vendas.csv')).toBeVisible();
  await expect.poll(() => eventTypes(page, eventsUrl), { timeout: 10_000 }).toEqual(expect.arrayContaining(['saiu_tela_cheia', 'tentou_colar']));

  // 5. Segunda aba no mesmo navegador: a primeira é bloqueada.
  const second = await page.context().newPage();
  await second.goto(desafio);
  await second.getByRole('button', { name: 'Iniciar prova (tela cheia)' }).click();
  await second.getByText('Dados e entregas do desafio').click();
  await expect(second.getByText('Baixar vendas.csv')).toBeVisible();
  await expect(page.getByText('Esta prova foi aberta em outra aba ou dispositivo')).toBeVisible();
  await expect(page.getByText('Baixar vendas.csv')).toHaveCount(0);
  await shot(page, '13-outra-aba');
  expect(await eventTypes(page, eventsUrl)).toContain('segunda_sessao');
  await second.close();
});
