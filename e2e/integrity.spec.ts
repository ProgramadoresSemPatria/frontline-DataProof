import { expect, test, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';

const uniq = () => randomBytes(4).toString('hex');

async function signUp(page: Page, name: string) {
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill(name);
  await page.getByLabel('E-mail').fill(`${name.toLowerCase()}-${uniq()}@example.test`);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
}

test('eventos de integridade: validação, resumo e isolamento', async ({ page, browser }) => {
  await signUp(page, 'Aluna');
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  const attemptPath = new URL(page.url()).pathname;
  const url = `${attemptPath}/eventos`;

  // Sem aceite do termo, o servidor não abre sessão de prova.
  expect((await page.request.post(url.replace('/eventos', '/sessao'), { data: { action: 'start' } })).status()).toBe(404);
  expect((await page.request.post(url, { data: { events: [{ type: 'inventado' }] } })).status()).toBe(400);
  expect((await page.request.post(url, { headers: { 'content-type': 'application/json' }, data: '{nao-json' })).status()).toBe(400);
  const ok = await page.request.post(url, { data: { events: [{ type: 'dois_rostos', evidence: 'dois rostos na câmera' }] } });
  expect(ok.status()).toBe(204);

  const res = await page.request.get(url);
  expect(res.headers()['cache-control']).toContain('no-store');
  const summary = await res.json();
  expect(summary.index).toBeLessThan(100);
  expect(summary.counts).toEqual({ dois_rostos: 1 });
  expect(summary.events.map((e: { type: string }) => e.type)).toEqual(['dois_rostos']);
  expect(summary.events.every((e: { origin: string }) => e.origin === 'navegador')).toBe(true);

  // Outro aluno não registra nem lê eventos da tentativa alheia.
  const other = await (await browser.newContext()).newPage();
  await signUp(other, 'Outro');
  expect((await other.request.post(url, { data: { events: [{ type: 'perdeu_foco' }] } })).status()).toBe(404);
  expect((await other.request.get(url)).status()).toBe(404);
  await other.context().close();

  // Teto de 2.000 eventos por tentativa, mesmo com envios simultâneos: já há 1; 41 lotes de 50 ao mesmo tempo → só 39 cabem.
  const batch = { events: Array.from({ length: 50 }, () => ({ type: 'perdeu_foco' })) };
  const statuses = await Promise.all(Array.from({ length: 41 }, () => page.request.post(url, { data: batch }).then(r => r.status())));
  expect(statuses.filter(s => s === 204)).toHaveLength(39);
  expect((await (await page.request.get(url)).json()).counts.perdeu_foco).toBe(39 * 50);

  // O evento de troca encerra a tentativa mesmo com o teto quase atingido; a gravação é idempotente.
  expect((await page.request.post(url, { data: { events: [{ type: 'trocou_aba', durationMs: 20_000 }, { type: 'dois_rostos' }] } })).status()).toBe(204);
  const finalSummary = await (await page.request.get(url)).json();
  expect(finalSummary.counts).toMatchObject({ trocou_aba: 1, dois_rostos: 2, perdeu_foco: 39 * 50 });
  await page.goto(`${attemptPath}/desafio`);
  await expect(page.getByRole('alert').getByRole('heading', { name: 'Tentativa desclassificada' })).toBeVisible();
});
