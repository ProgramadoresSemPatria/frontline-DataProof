import { expect, test, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { CLEAN_COLUMNS, REVENUE_COLUMNS, runReference } from '../src/domain/data-engineer/reference';

/** Print de cada tela, por projeto (desktop/mobile). */
const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-${name}.png`, fullPage: true });
const uniq = () => randomBytes(4).toString('hex');
const PASSWORD = 'senha-de-teste-123';

async function signUp(page: Page, name: string) {
  const email = `${name.toLowerCase()}-${uniq()}@example.test`;
  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill(name);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(PASSWORD);
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/trilhas$/);
  return email;
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

const toCsv = (rows: Record<string, unknown>[], cols: readonly string[]) => [cols.join(','), ...rows.map(r => cols.map(c => String(r[c])).join(','))].join('\n') + '\n';
const file = (name: string, text: string) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });

test('jornada Data Engineer: cadastro, vídeos, desafio e isolamento', async ({ page, browser }) => {
  test.setTimeout(180_000);
  // Telas públicas e erro de login.
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Certificação com trabalho real' })).toBeVisible();
  await expect(page.getByText('Versão em desenvolvimento: a emissão de certificados ainda não está disponível.')).toBeVisible();
  await shot(page, '01-inicio');
  await signIn(page, 'ninguem@example.test', 'errada-errada');
  await expect(page.locator('p[role=alert]')).toHaveText('E-mail ou senha incorretos.');
  await shot(page, '02-entrar-erro');

  // Administrador cadastra um vídeo (link inválido é recusado).
  await signIn(page, process.env.E2E_ADMIN_EMAIL!, process.env.E2E_ADMIN_PASSWORD!);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByLabel('Trilha e bloco').selectOption('data-engineer:de-ingestao');
  await page.getByLabel('Título').fill('Vídeo de teste E2E');
  await page.getByLabel('Link do YouTube').fill('https://vimeo.com/123');
  await page.getByRole('button', { name: 'Cadastrar vídeo' }).click();
  await expect(page.locator('p[role=alert]')).toContainText('YouTube');
  // O formulário é limpo após cada envio.
  await page.getByLabel('Trilha e bloco').selectOption('data-engineer:de-ingestao');
  await page.getByLabel('Título').fill('Vídeo de teste E2E');
  await page.getByLabel('Link do YouTube').fill('https://www.youtube.com/watch?v=aaaaaaaaaaa');
  await page.getByRole('button', { name: 'Cadastrar vídeo' }).click();
  await expect(page.locator('p[role=status]')).toHaveText('Vídeo cadastrado.');
  await page.reload();
  await expect(page.getByRole('link', { name: 'Vídeo de teste E2E' }).first()).toBeVisible();
  await shot(page, '03-admin');
  await page.getByRole('button', { name: 'Sair' }).click();

  // Aluno escolhe a trilha.
  await signUp(page, 'Aluna');
  await expect(page.locator('[data-track="full-stack"]').getByRole('button', { name: 'Em breve' })).toBeDisabled();
  await shot(page, '04-trilhas');
  await page.locator('[data-track="data-engineer"]').getByRole('button', { name: 'Iniciar tentativa' }).click();
  await expect(page).toHaveURL(/\/tentativas\/[a-f0-9]{24}$/);
  await expect(page.getByText('Política de nota aprovada: corte de 75/100 e mínimo de 50% em cada componente. Nenhum certificado é emitido nesta versão.')).toBeVisible();
  const attemptUrl = page.url();

  // Vídeo: marcar e desfazer (autodeclarado, sem pontos).
  const block = page.locator('[data-block="de-ingestao"]');
  await block.getByRole('button', { name: 'Marcar como assistido' }).first().click();
  await expect(block.getByRole('button', { name: '✓ Assistido' }).first()).toBeVisible();
  await expect(page.getByText(/de \d+ marcados como assistidos/)).toContainText(/[1-9]\d* de/);
  await shot(page, '05-tentativa');
  await block.getByRole('button', { name: '✓ Assistido' }).first().click();
  await expect(block.getByRole('button', { name: 'Marcar como assistido' }).first()).toBeVisible();

  // Os blocos não têm teste nem pontos: a nota vem só do desafio (funcionamento, qualidade e defesa).
  await expect(page.getByText('Os blocos e vídeos são para estudo e não valem pontos.')).toBeVisible();

  // Desafio: baixa o lote da variante e envia as saídas da solução de referência.
  await page.getByRole('link', { name: 'Abrir desafio' }).click();
  // Consentimento LGPD e modo prova (tela cheia) antes de ver o desafio.
  await page.getByLabel(/Li e aceito/).check();
  await page.getByRole('button', { name: 'Aceitar e continuar' }).click();
  await page.getByRole('button', { name: 'Iniciar prova (tela cheia)' }).click();
  await expect(page.getByText('Baixar vendas.csv')).toBeVisible();
  const questionBank = page.getByRole('region', { name: 'Questões da prova Data Engineer' });
  await expect(questionBank.getByRole('heading', { name: 'Questões da prova' })).toBeVisible();
  await expect(questionBank.getByText('Banco data-engineer-v1')).toBeVisible();
  await expect(questionBank.locator('ol > li.question-item')).toHaveCount(1);
  await expect(questionBank.getByText('Questão 1 de 8')).toBeVisible();
  const firstQuestion = questionBank.locator('li.question-item');
  await firstQuestion.locator('input[type="radio"]').nth(1).check();
  await firstQuestion.getByLabel(/Justificativa da quest/).fill('Escolhi esta alternativa pela evidência do enunciado.');
  const practiceCount = 2;
  const candidateSolutions = new Map<string, string>();
  for (let index = 0; index < 8; index += 1) {
    await expect(questionBank.locator('li.question-item')).toHaveCount(1);
    await expect(questionBank.getByText(`Questão ${index + 1} de 8`)).toBeVisible();
    const practiceQuestion = questionBank.locator('li.question-item:has([data-testid^="editor-"])');
    if (await practiceQuestion.count() === 0) {
      if (index < 7) await questionBank.getByRole('button', { name: 'Próxima questão' }).click();
      continue;
    }
    const editorSurface = practiceQuestion.locator('[data-testid^="editor-"]');
    const editorCanvas = editorSurface.locator('.monaco-editor .view-lines');
    const language = await editorSurface.getAttribute('data-language');
    const questionId = (await editorSurface.getAttribute('data-testid'))?.replace('editor-', '');
    // CI usa banco sintetico com exemplos identidade (1 -> 1, 2 -> 2).
    // A fonte privada local usa as solucoes do desafio real abaixo.
    const candidateCode = questionId?.startsWith('e2e-practice-')
      ? 'solve=lambda dados: dados'
      : language === 'sql'
      ? 'SELECT order_date AS date, store_id, SUM(total_cents) AS revenue_cents, COUNT(*) AS orders FROM clean_orders GROUP BY order_date, store_id ORDER BY date, store_id;'
      : questionId === 'de-pratica-normalizar-validar-deduplicar'
        ? `solve=lambda dados: list({row['order_id']: {**{key: str(value).strip() for key, value in row.items()}, 'store_id': str(row['store_id']).strip().upper(), 'product_sku': str(row['product_sku']).strip().upper()} for row in dados if row.get('order_id')}.values())`
        : `solve=lambda dados: [dict(date=key[0], store_id=key[1], revenue_cents=sum(int(row['total_cents']) for row in dados if (row['order_date'], row['store_id']) == key), orders=sum(1 for row in dados if (row['order_date'], row['store_id']) == key)) for key in sorted({(row['order_date'], row['store_id']) for row in dados})]`;
    if (!questionId || !language) throw new Error('Questão prática sem editor ou linguagem.');
    candidateSolutions.set(questionId, candidateCode);
    await editorCanvas.click({ position: { x: 2, y: 6 }, force: true });
    await page.keyboard.insertText(candidateCode);
    await expect(practiceQuestion.getByRole('button', { name: 'Executar' })).toBeEnabled({ timeout: 2_000 });
    await practiceQuestion.getByRole('button', { name: 'Executar' }).click();
    await expect(practiceQuestion.getByText('2 de 2 passaram')).toBeVisible({ timeout: 30_000 });
    await expect(practiceQuestion.getByText(/não alteram a nota/)).toBeVisible();
    if (index < 7) await questionBank.getByRole('button', { name: 'Próxima questão' }).click();
  }
  expect(candidateSolutions.size).toBe(practiceCount);
  await shot(page, '06-execucao-correta');
  // O teste de seleção/reinício do Monaco usa teclado físico; no projeto mobile,
  // cobrimos execução e persistência das duas questões práticas acima.
  if (test.info().project.name === 'desktop') {
    while (await questionBank.locator('li.question-item:has([data-language="python"])').count() === 0) {
      await questionBank.getByRole('button', { name: 'Questão anterior' }).click();
    }
    const pythonQuestion = questionBank.locator('li.question-item:has([data-language="python"])').first();
    const pythonEditorSurface = pythonQuestion.locator('[data-testid^="editor-"]');
    const pythonQuestionId = (await pythonEditorSurface.getAttribute('data-testid'))?.replace('editor-', '');
    if (!pythonQuestionId) throw new Error('A variante não contém questão Python para testar o limite de execução.');
    const infiniteCode = 'solve=lambda dados: exec("while True: pass")';
    const validCode = candidateSolutions.get(pythonQuestionId);
    if (!validCode) throw new Error('A questão Python não manteve o código válido de referência para testar reinício.');
    const pythonCanvas = pythonEditorSurface.locator('.monaco-editor .view-lines');
    const pythonInput = pythonQuestion.getByRole('textbox', { name: `Código da questão ${pythonQuestionId}` });
    async function replacePythonCode(code: string) {
      await pythonCanvas.click({ position: { x: 2, y: 6 }, force: true });
      await pythonInput.focus();
      await pythonInput.press('ControlOrMeta+A');
      await page.keyboard.press('Backspace');
      await page.keyboard.insertText(code);
      await expect.poll(async () => JSON.parse(await questionBank.locator('input[name="candidateAnswers"]').inputValue())
        .find((answer: { questionId: string }) => answer.questionId === pythonQuestionId)?.code).toBe(code);
    }
    await replacePythonCode(infiniteCode);
    await expect(pythonQuestion.getByRole('button', { name: 'Executar' })).toBeEnabled({ timeout: 2_000 });
    candidateSolutions.set(pythonQuestionId, infiniteCode);
    await pythonQuestion.getByRole('button', { name: 'Executar' }).click();
    await expect(pythonQuestion.getByRole('button', { name: 'Parar execução' })).toBeVisible();
    await pythonQuestion.getByRole('button', { name: 'Parar execução' }).click();
    await expect(pythonQuestion.getByText('Execução interrompida.')).toBeVisible();

    // Parar encerra o Worker; a próxima execução deve criar outro e funcionar normalmente.
    await replacePythonCode(validCode);
    await pythonQuestion.getByRole('button', { name: 'Executar' }).click();
    await expect(pythonQuestion.getByText('2 de 2 passaram')).toBeVisible({ timeout: 30_000 });

    // Verifica o limite automático de 10 s, sem depender do botão Parar.
    await replacePythonCode(infiniteCode);
    candidateSolutions.set(pythonQuestionId, infiniteCode);
    await pythonQuestion.getByRole('button', { name: 'Executar' }).click();
    await expect(pythonQuestion.getByRole('alert')).toContainText('Tempo limite de 10 segundos atingido', { timeout: 30_000 });
  }
  const executionEventsUrl = `${attemptUrl}/eventos`;
  await expect.poll(async () => {
    const summary = await (await page.request.get(executionEventsUrl)).json();
    return summary.counts.execucao_codigo ?? 0;
  }).toBeGreaterThan(0);
  const executionSummary = await (await page.request.get(executionEventsUrl)).json();
  const executionEvents = executionSummary.events.filter((event: { type: string }) => event.type === 'execucao_codigo');
  expect(executionEvents.length).toBeGreaterThanOrEqual(practiceCount);
  expect(JSON.stringify(executionEvents)).not.toContain('solve=');
  await expect(questionBank.getByText('Respostas salvas automaticamente.')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Iniciar prova (tela cheia)' }).click();
  await expect(questionBank).toBeVisible();
  await expect(firstQuestion.locator('input[type="radio"]').nth(1)).toBeChecked();
  await expect(firstQuestion.getByLabel(/Justificativa da quest/)).toHaveValue('Escolhi esta alternativa pela evidência do enunciado.');
  const persistedAnswers = JSON.parse(await questionBank.locator('input[name="candidateAnswers"]').inputValue()) as { questionId: string; code?: string }[];
  for (const [questionId, code] of candidateSolutions) {
    expect(persistedAnswers.find(answer => answer.questionId === questionId)?.code).toBe(code);
  }
  const renderedExam = await page.content();
  expect(renderedExam).not.toContain('correctOptionId');
  expect(renderedExam).not.toContain('parameterValues');
  expect(renderedExam).not.toContain('wrongAnswerPenalty');
  expect(renderedExam).not.toContain('"rubric"');
  await shot(page, '06-desafio');
  const csv = await (await page.request.get(`${attemptUrl}/desafio/lote`)).text();
  expect(csv.split('\n')[0]).toBe('order_id,order_date,store_id,customer_id,product_sku,quantity,unit_price');
  const ref = runReference(csv);
  const clean = toCsv(ref.clean, CLEAN_COLUMNS), revenue = toCsv(ref.dailyRevenue, REVENUE_COLUMNS);
  const upload = async (rerunClean: string) => {
    await page.getByLabel('Execução 1: clean.csv').setInputFiles(file('clean.csv', clean));
    await page.getByLabel('Execução 1: daily_revenue.csv').setInputFiles(file('daily_revenue.csv', revenue));
    await page.getByLabel('Reexecução: clean.csv').setInputFiles(file('clean.csv', rerunClean));
    await page.getByLabel('Reexecução: daily_revenue.csv').setInputFiles(file('daily_revenue.csv', revenue));
    await page.getByRole('button', { name: 'Avaliar saídas' }).click();
    await expect(page.getByText('Saídas avaliadas. Veja o resultado abaixo.')).toBeVisible();
  };
  await upload(clean);
  const evaluation = page.getByRole('region', { name: 'Avaliação das saídas' });
  await expect(evaluation.getByText('Funcionamento: 100%')).toBeVisible();
  await expect(evaluation.getByText(/50 obtidos/)).toBeVisible();
  await shot(page, '07-desafio-avaliado');
  // Reexecução que duplica registros: o critério crítico de idempotência falha.
  const duplicated = clean + clean.split('\n').slice(1, 4).join('\n') + '\n';
  await upload(duplicated);
  await expect(evaluation.getByRole('row', { name: /Reexecução não duplica registros/ }).getByText('0%')).toBeVisible();
  // Os envios não pausam a prova.
  await expect(page.getByRole('heading', { name: 'Prova pausada' })).toHaveCount(0);
  await shot(page, '08-desafio-reexecucao-falha');

  // Isolamento: outro aluno não vê a tentativa nem baixa o lote.
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await signUp(otherPage, 'Outro');
  const res = await otherPage.goto(attemptUrl);
  expect(res?.status()).toBe(404);
  await expect(otherPage.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();
  expect((await otherPage.request.get(`${attemptUrl}/desafio/lote`)).status()).toBe(404);
  await otherPage.screenshot({ path: `e2e/screenshots/${test.info().project.name}-09-isolamento.png`, fullPage: true });
  await other.close();
  while (await questionBank.getByRole('button', { name: 'Próxima questão' }).count()) {
    await questionBank.getByRole('button', { name: 'Próxima questão' }).click();
  }
  await page.getByRole('button', { name: 'Enviar prova final' }).click();
  await expect(page.getByText('Prova enviada em')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enviar prova final' })).toHaveCount(0);
  await expect(page.getByLabel('Execução 1: clean.csv')).toHaveCount(0);
  await page.getByText('Prova enviada em').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-10-prova-enviada-viewport.png` });
  await shot(page, '10-prova-enviada');
  if (process.env.E2E_RECORD_VIDEO === '1') await page.waitForTimeout(11_000);
});
