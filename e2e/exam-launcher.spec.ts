import { expect, test, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { PROHIBITED_EXECUTABLE_NAMES } from '../src/domain/seb-config';

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-${name}.png`, fullPage: true });
const uniq = () => randomBytes(4).toString('hex');

async function signUp(page: Page, name: string) {
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill(name);
  await page.getByLabel('E-mail').fill(`${name.toLowerCase()}-${uniq()}@example.test`);
  await page.getByLabel('Senha').fill('senha-de-teste-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
}

test('entrada DataProof Exam, fallback Plano B (/dataproof.seb) e saída limpa (/sair-prova)', async ({
  page,
  browser,
}) => {
  await signUp(page, 'CandidatoExam');
  await page.locator('[data-track="ai-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  const attemptId = new URL(page.url()).pathname.split('/').pop()!;

  await page.getByRole('link', { name: 'Abrir desafio' }).click();
  await expect(page).toHaveURL(`/tentativas/${attemptId}/instrucoes`);
  await expect(page.getByRole('heading', { name: 'Antes de começar a prova' })).toBeVisible();
  await expect(page.getByText('Perfil: AI Engineer')).toBeVisible();

  await expect(page.getByRole('link', { name: 'Abrir no DataProof Exam' })).toHaveAttribute(
    'href',
    `dataproof://prova/${attemptId}/desafio`,
  );
  await expect(page.getByRole('link', { name: 'Baixar DataProof Exam' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Guia rápido de instalação/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Abrir no Safe Exam Browser (Plano B)' })).toHaveAttribute(
    'href',
    'seb://127.0.0.1:3100/dataproof.seb',
  );
  await shot(page, '17-instrucoes-dataproof-exam');

  // Isolamento: outro aluno não acessa as instruções da tentativa alheia.
  const otherContext = await browser.newContext();
  const otherPage = await otherContext.newPage();
  await signUp(otherPage, 'Intruso');
  const forbiddenRes = await otherPage.goto(`/tentativas/${attemptId}/instrucoes`);
  expect(forbiddenRes?.status()).toBe(404);
  await otherContext.close();

  // Simula visualização dentro do DataProof Exam / SEB (User-Agent com SEB/).
  const sebContext = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 SEB/3.10.0',
  });
  await sebContext.addCookies(await page.context().cookies());
  const sebPage = await sebContext.newPage();
  await sebPage.goto(`/tentativas/${attemptId}/instrucoes`);
  await expect(sebPage.getByRole('heading', { name: 'Ambiente DataProof Exam detectado' })).toBeVisible();
  await expect(sebPage.getByRole('link', { name: 'Iniciar prova' })).toHaveAttribute(
    'href',
    `/tentativas/${attemptId}/desafio`,
  );
  await expect(sebPage.getByRole('link', { name: 'Encerrar aplicativo de prova' })).toHaveAttribute(
    'href',
    '/sair-prova',
  );
  await shot(sebPage, '17b-instrucoes-dentro-do-app');
  await sebContext.close();

  // Verifica download e paridade da blacklist de 73 processos em /dataproof.seb.
  const sebResponse = await page.request.get('/dataproof.seb');
  expect(sebResponse.status()).toBe(200);
  expect(sebResponse.headers()['content-type']).toBe('application/seb');
  expect(sebResponse.headers()['content-disposition']).toContain('filename="dataproof.seb"');
  expect(sebResponse.headers()['cache-control']).toContain('no-store');
  const sebXml = await sebResponse.text();
  expect(sebXml).toContain('<key>quitURL</key>\n  <string>http://127.0.0.1:3100/sair-prova</string>');
  expect(sebXml).toContain('<key>sendBrowserExamKey</key>\n  <true />');
  for (const executable of PROHIBITED_EXECUTABLE_NAMES) {
    expect(sebXml).toContain(`<string>${executable}</string>`);
  }

  // Verifica rota pública /sair-prova (QuitUrl do executável).
  const quitRes = await page.goto('/sair-prova');
  expect(quitRes?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Encerrar sessão de prova' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Fechar DataProof Exam' })).toHaveAttribute('href', '/sair-prova');
  await shot(page, '18-sair-prova');
});
