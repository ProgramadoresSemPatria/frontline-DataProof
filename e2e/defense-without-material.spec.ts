import { randomUUID } from 'node:crypto';
import { MongoClient, ObjectId } from 'mongodb';
import { expect, test } from '@playwright/test';
import { completeCheckIn } from './checkin';

test('prova só com alternativas mantém o envio e explica por que a decisão está pendente', async ({ page }) => {
  test.skip(process.env.E2E_OPENAI_LIVE === '1', 'Jornada com provedor simulado.');
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill('Teste de alternativas');
  await page.getByLabel('E-mail').fill(`alternativas-${randomUUID()}@example.test`);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  const base = new URL(page.url()).pathname;
  const attemptId = new ObjectId(base.split('/').pop());

  await page.getByRole('link', { name: 'Abrir desafio' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}\/instrucoes$/);
  await page.getByRole('link', { name: 'Iniciar prova' }).click();
  await page.getByLabel(/Li e aceito/).check();
  await page.getByRole('button', { name: 'Aceitar e continuar' }).click();
  await completeCheckIn(page);
  await page.getByRole('button', { name: 'Iniciar prova (tela cheia)' }).click();
  await page.getByRole('radio').nth(1).check();
  const total = Number(await page.getByRole('progressbar').getAttribute('max'));
  for (let index = 1; index < total; index++) await page.getByRole('button', { name: 'Próxima questão' }).click();
  await expect(page.getByText(/Se enviar só alternativas/)).toBeVisible();
  await page.getByRole('button', { name: 'Enviar prova final' }).click();
  await expect(page).toHaveURL(new RegExp(`${base}/defesa$`));
  await expect(page.getByRole('heading', { name: 'Faltam trechos para a entrevista' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Começar resposta/ })).toHaveCount(0);
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-defesa-sem-material.png`, fullPage: true });
  await page.getByRole('link', { name: 'Consultar situação da tentativa' }).click();
  await expect(page).toHaveURL(new RegExp(`${base}/resultado$`));
  await expect(page.getByRole('region', { name: 'Resultado pendente' }).getByText(/a decisão permanece pendente/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Emitir certificado' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Decisão pendente' })).toBeVisible();
  expect((await page.request.post(`${base}/decisao`)).status()).toBe(409);
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-resultado-sem-material.png`, fullPage: true });
  await page.getByRole('link', { name: /Voltar à trilha/ }).click();
  await expect(page).toHaveURL(new RegExp(`${base}$`));

  const mongo = await new MongoClient(process.env.MONGODB_URI!).connect();
  try {
    const database = mongo.db(process.env.MONGODB_DB);
    const attempt = await database.collection('attempts').findOne({ _id: attemptId });
    expect(attempt?.state).toBe('submitted');
    expect(attempt?.candidateAnswers).toContainEqual(expect.objectContaining({ kind: 'analysis', selectedOptionId: expect.any(String), justification: '' }));
    for (const collection of ['submissions', 'defenseAnswers', 'decisions', 'credentials']) {
      expect(await database.collection(collection).countDocuments({ attemptId })).toBe(0);
    }
  } finally { await mongo.close(); }
});
