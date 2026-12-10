/**
 * Avaliador do desafio prático Data Engineer. Compara os CSVs enviados pelo candidato
 * (execução 1 e estado final após reexecutar o mesmo lote) com a implementação de referência.
 * O conteúdo enviado é dado NÃO confiável: só é lido como texto, com limites de tamanho.
 * A evidência é curta e nunca despeja os dados esperados.
 */
import { CLEAN_COLUMNS, REVENUE_COLUMNS, isValidDate, runReference, type CleanSale } from './reference';

export const MAX_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_FILE_LINES = 20_000;

export type RunOutput = { clean: string; dailyRevenue: string };
export type Submission = { run1: RunOutput; rerun: RunOutput };

export type Criterion = { id: string; label: string; weight: number; passed: boolean; score: number; evidence: string };
export type Evaluation = {
  criteria: Criterion[];
  functionality: number;
  critical: { id: string; label: string; passed: boolean }[];
};

type Table = { rows: Record<string, string>[] } | { error: string };

/** Parser simples e tolerante: cabeçalho obrigatório, trim, aspas externas removidas, ordem de colunas livre. */
export function parseCsv(text: unknown, required: readonly string[]): Table {
  if (typeof text !== 'string') return { error: 'arquivo ausente' };
  if (Buffer.byteLength(text, 'utf8') > MAX_FILE_BYTES) return { error: 'arquivo maior que 2 MB' };
  const lines = text.replace(/\r/g, '').split('\n');
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  if (lines.length > MAX_FILE_LINES) return { error: `mais de ${MAX_FILE_LINES} linhas` };
  if (!lines.length) return { error: 'arquivo vazio' };
  const clean = (s: string) => s.trim().replace(/^"(.*)"$/, '$1').trim();
  const header = lines[0].split(',').map((h) => clean(h).toLowerCase());
  const missing = required.filter((c) => !header.includes(c));
  if (missing.length) return { error: `colunas ausentes: ${missing.join(', ')}` };
  const rows = lines.slice(1).filter((l) => l.trim() !== '').map((l) => {
    const f = l.split(',');
    const o: Record<string, string> = {};
    header.forEach((h, i) => (o[h] = clean(f[i] ?? '')));
    return o;
  });
  return { rows };
}

const isInt = (s: string) => /^-?\d+$/.test(s);
const sample = (xs: string[]) => xs.slice(0, 3).join(', ') + (xs.length > 3 ? '…' : '');
const rowsOf = (t: Table) => ('rows' in t ? t.rows : []);

function typeErrorsClean(rows: Record<string, string>[]): number {
  return rows.filter(
    (r) => !isValidDate(r.order_date) || !isInt(r.quantity) || !isInt(r.unit_price_cents) || !isInt(r.total_cents),
  ).length;
}
function typeErrorsRevenue(rows: Record<string, string>[]): number {
  return rows.filter((r) => !isValidDate(r.date) || !isInt(r.revenue_cents) || !isInt(r.orders)).length;
}

const cleanKey = (r: Record<string, string>) =>
  CLEAN_COLUMNS.map((c) => (c === 'store_id' || c === 'product_sku' ? r[c]?.toUpperCase() : r[c])).join('|');
const expectedCleanKey = (s: CleanSale) => CLEAN_COLUMNS.map((c) => String(s[c])).join('|');
const revKey = (r: Record<string, string>) => `${r.date}|${r.store_id?.toUpperCase()}`;

function multiset(keys: string[]) {
  const m = new Map<string, number>();
  for (const k of keys) m.set(k, (m.get(k) ?? 0) + 1);
  return m;
}
function sameMultiset(a: string[], b: string[]) {
  if (a.length !== b.length) return false;
  const ma = multiset(a);
  const mb = multiset(b);
  for (const [k, v] of ma) if (mb.get(k) !== v) return false;
  return true;
}
function duplicatedIds(rows: Record<string, string>[]) {
  return [...multiset(rows.map((r) => r.order_id))].filter(([, n]) => n > 1).map(([k]) => k);
}

type ParsedSubmission = {
  c1: Table;
  r1: Table;
  c2: Table;
  r2: Table;
};

function criterion(id: string, label: string, weight: number, score: number, evidence: string): Criterion {
  return { id, label, weight, score, passed: score >= 1, evidence };
}

function schemaCriterion(tables: ParsedSubmission): Criterion {
  const names = { c1: 'execução 1/clean', r1: 'execução 1/receita', c2: 'reexecução/clean', r2: 'reexecução/receita' };
  const problems: string[] = [];
  for (const key of ['c1', 'r1', 'c2', 'r2'] as const) {
    const table = tables[key];
    if ('error' in table) {
      problems.push(`${names[key]}: ${table.error}`);
      continue;
    }

    const errors = key[0] === 'c' ? typeErrorsClean(table.rows) : typeErrorsRevenue(table.rows);
    if (errors) problems.push(`${names[key]}: ${errors} linha(s) com tipo inválido`);
  }

  const score = (4 - problems.length) / 4;
  const evidence = problems.length ? problems.join('; ') : 'colunas e tipos corretos nos 4 arquivos';
  return criterion('esquema', 'Colunas e tipos das saídas', 1, score, evidence);
}

function rejectedRowsCriterion(ref: ReturnType<typeof runReference>, inputLines: string[], clean: Table): Criterion {
  const cleanRows = rowsOf(clean);
  const expectedIds = new Set(ref.clean.map((sale) => sale.order_id));
  const invalidOnly = new Set<string>();
  for (const rejected of ref.rejected) {
    const id = inputLines[rejected.line - 1]?.split(',')[0]?.trim();
    if (id && !expectedIds.has(id)) invalidOnly.add(id);
  }

  const leaked = [...new Set(cleanRows.map((row) => row.order_id))].filter((id) => invalidOnly.has(id));
  const passed = 'rows' in clean && leaked.length === 0;
  const evidence = 'error' in clean
    ? 'clean da execução 1 ilegível'
    : passed
      ? 'nenhuma linha inválida no clean'
      : `${leaked.length} linha(s) inválida(s) no clean: ${sample(leaked)}`;
  return criterion('invalidas_rejeitadas', 'Linhas inválidas fora do resultado limpo', 2, passed ? 1 : 0, evidence);
}

function deduplicationCriterion(ref: ReturnType<typeof runReference>, inputLines: string[], clean: Table): Criterion {
  const cleanRows = rowsOf(clean);
  const duplicates = duplicatedIds(cleanRows);
  const sourceCounts = multiset(
    inputLines.slice(1).map((line) => line.split(',')[0]?.trim()).filter((id): id is string => !!id),
  );
  const rowsById = new Map(cleanRows.map((row) => [row.order_id, row]));
  const wrongVersion: string[] = [];
  for (const sale of ref.clean) {
    if ((sourceCounts.get(sale.order_id) ?? 0) < 2) continue;
    const row = rowsById.get(sale.order_id);
    if (row && cleanKey(row) !== expectedCleanKey(sale)) wrongVersion.push(sale.order_id);
  }

  const passed = 'rows' in clean && duplicates.length === 0 && wrongVersion.length === 0;
  const evidenceParts: string[] = [];
  if (duplicates.length) evidenceParts.push(`${duplicates.length} order_id duplicado(s): ${sample(duplicates)}`);
  if (wrongVersion.length) evidenceParts.push(`${wrongVersion.length} conflito(s) sem a última ocorrência: ${sample(wrongVersion)}`);
  const evidence = 'error' in clean
    ? 'clean da execução 1 ilegível'
    : evidenceParts.join('; ') || 'sem duplicatas';
  return criterion('deduplicacao', 'Duplicatas removidas (última ocorrência vence)', 2, passed ? 1 : 0, evidence);
}

function cleanRecordsCriterion(ref: ReturnType<typeof runReference>, clean: Table): Criterion {
  const expected = new Set(ref.clean.map(expectedCleanKey));
  const received = rowsOf(clean).map(cleanKey);
  const matched = new Set(received.filter((key) => expected.has(key))).size;
  const denominator = Math.max(expected.size, received.length, 1);
  const evidence = `esperado ${expected.size} registros, recebido ${received.length}; ${matched} corretos`;
  return criterion('registros_limpos', 'Registros limpos corretos', 3, matched / denominator, evidence);
}

function dailyRevenueCriterion(ref: ReturnType<typeof runReference>, revenue: Table): Criterion {
  const received = rowsOf(revenue);
  const receivedByKey = new Map(received.map((row) => [revKey(row), row]));
  let matched = 0;
  let divergentGroups = 0;
  for (const expected of ref.dailyRevenue) {
    const row = receivedByKey.get(`${expected.date}|${expected.store_id}`);
    if (row && row.revenue_cents === String(expected.revenue_cents) && row.orders === String(expected.orders)) matched++;
    else divergentGroups++;
  }

  const denominator = Math.max(ref.dailyRevenue.length, received.length, 1);
  const evidence = `esperado ${ref.dailyRevenue.length} grupos, recebido ${received.length}; ${matched} corretos` +
    (divergentGroups ? `; ${divergentGroups} grupos divergentes` : '');
  return criterion('receita_diaria', 'Receita diária por loja (centavos)', 2, matched / denominator, evidence);
}

function idempotencyCriterion(tables: ParsedSubmission): Criterion {
  const errors: string[] = [];
  if ('error' in tables.c1 || 'error' in tables.c2 || 'error' in tables.r1 || 'error' in tables.r2) {
    errors.push('arquivo(s) ilegível(is)');
  } else {
    const cleanRun1 = rowsOf(tables.c1).map(cleanKey);
    const cleanRerun = rowsOf(tables.c2).map(cleanKey);
    if (!sameMultiset(cleanRun1, cleanRerun)) errors.push(`clean: execução 1 tem ${cleanRun1.length} registros, reexecução ${cleanRerun.length}`);

    const duplicates = duplicatedIds(rowsOf(tables.c2));
    if (duplicates.length) errors.push(`${duplicates.length} order_id duplicado(s) após reexecução: ${sample(duplicates)}`);

    const revenueKey = (row: Record<string, string>) => `${revKey(row)}|${row.revenue_cents}|${row.orders}`;
    const revenueRun1 = rowsOf(tables.r1).map(revenueKey);
    const revenueRerun = rowsOf(tables.r2).map(revenueKey);
    if (!sameMultiset(revenueRun1, revenueRerun)) errors.push('receita diária mudou na reexecução');
  }

  const evidence = errors.join('; ') || 'reexecução idêntica à execução 1';
  return criterion('idempotencia', 'Reexecução não duplica registros', 2, errors.length ? 0 : 1, evidence);
}

function summarizeEvaluation(criteria: Criterion[]): Evaluation {
  const totalWeight = criteria.reduce((total, item) => total + item.weight, 0);
  const functionality = criteria.reduce((total, item) => total + item.weight * item.score, 0) / totalWeight;
  const criticalIds = ['invalidas_rejeitadas', 'deduplicacao', 'idempotencia'];
  const critical = criteria
    .filter((item) => criticalIds.includes(item.id))
    .map(({ id, label, passed }) => ({ id, label, passed }));
  return { criteria, functionality, critical };
}

export function evaluateSubmission(csv: string, submission: Submission): Evaluation {
  const ref = runReference(csv);
  const inputLines = csv.replace(/\r/g, '').split('\n');
  const tables: ParsedSubmission = {
    c1: parseCsv(submission?.run1?.clean, CLEAN_COLUMNS),
    r1: parseCsv(submission?.run1?.dailyRevenue, REVENUE_COLUMNS),
    c2: parseCsv(submission?.rerun?.clean, CLEAN_COLUMNS),
    r2: parseCsv(submission?.rerun?.dailyRevenue, REVENUE_COLUMNS),
  };

  const criteria = [
    schemaCriterion(tables),
    rejectedRowsCriterion(ref, inputLines, tables.c1),
    deduplicationCriterion(ref, inputLines, tables.c1),
    cleanRecordsCriterion(ref, tables.c1),
    dailyRevenueCriterion(ref, tables.r1),
    idempotencyCriterion(tables),
  ];
  return summarizeEvaluation(criteria);
}

/** Remove chaves de referência de avaliações antigas antes de exibi-las ao candidato. */
export function toPublicEvaluation(evaluation: Evaluation): Evaluation {
  return {
    ...evaluation,
    criteria: evaluation.criteria.map((item) => item.id === 'receita_diaria' && !item.passed
      ? { ...item, evidence: 'Há divergências nos grupos da receita diária; revise as chaves e os valores enviados.' }
      : item),
  };
}
