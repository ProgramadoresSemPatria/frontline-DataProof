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

test('I1: recarga retoma a sessão; troca real de aba desclassifica no servidor', async ({ page }) => {
  test.setTimeout(90_000);
  await signUp(page, 'I1');
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  const attemptUrl = new URL(page.url()).pathname;
  const challengeUrl = `${attemptUrl}/desafio`;
  const eventsUrl = `${attemptUrl}/eventos`;
  await page.goto(challengeUrl);
  await page.getByLabel(/Li e aceito/).check();
  await page.getByRole('button', { name: 'Aceitar e continuar' }).click();
  await page.getByRole('button', { name: 'Iniciar prova (tela cheia)' }).click();
  await page.getByText('Dados e entregas do desafio').click();
  await expect(page.getByText('Baixar vendas.csv')).toBeVisible();
  const fileChooserPromise = page.waitForEvent('filechooser');
  await page.getByLabel('Execução 1: clean.csv').click();
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles({ name: 'clean.csv', mimeType: 'text/csv', buffer: Buffer.from('order_id\n') });
  await expect.poll(async () => (await (await page.request.get(eventsUrl)).json()).counts.trocou_aba ?? 0).toBe(0);

  // Recarregar é retomada da mesma aba: não gera evento de troca nem nova sessão concorrente.
  await page.reload();
  await page.getByRole('button', { name: 'Iniciar prova (tela cheia)' }).click();
  await page.getByText('Dados e entregas do desafio').click();
  await expect(page.getByText('Baixar vendas.csv')).toBeVisible();
  await expect.poll(async () => {
    const counts = (await (await page.request.get(eventsUrl)).json()).counts;
    return [counts.trocou_aba ?? 0, counts.segunda_sessao ?? 0];
  }).toEqual([0, 0]);

  // O Chromium headless não alterna document.hidden ao trazer outra página à frente; simulamos o sinal nativo.
  const other = await page.context().newPage();
  await other.goto('/');
  await other.bringToFront();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByRole('alert').getByRole('heading', { name: 'Tentativa desclassificada' })).toBeVisible({ timeout: 10_000 });
  await expect.poll(async () => (await (await page.request.get(eventsUrl)).json()).counts.trocou_aba ?? 0).toBe(1);
  expect((await page.request.post(eventsUrl, { data: { events: [{ type: 'trocou_aba', durationMs: 300 }] } })).status()).toBe(204);
  await expect.poll(async () => (await (await page.request.get(eventsUrl)).json()).counts.trocou_aba ?? 0).toBe(1);
  await shot(page, '14-i1-desclassificada');

  // O estado persiste após refresh; conteúdo e envio ficam bloqueados.
  await page.reload();
  await expect(page.getByRole('alert').getByRole('heading', { name: 'Tentativa desclassificada' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enviar prova final' })).toHaveCount(0);
  expect((await page.request.post(`${attemptUrl}/decisao`)).status()).toBe(409);
  await page.goto(`${attemptUrl}/resultado`);
  await expect(page.getByRole('heading', { name: 'Tentativa desclassificada' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Emitir certificado' })).toHaveCount(0);
  await shot(page, '15-i1-resultado-desclassificado');
  if (process.env.E2E_RECORD_VIDEO === '1') await page.waitForTimeout(11_000);
});
