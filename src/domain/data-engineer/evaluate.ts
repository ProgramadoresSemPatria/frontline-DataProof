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

export function evaluateSubmission(csv: string, submission: Submission): Evaluation {
  const ref = runReference(csv);
  const inputLines = csv.replace(/\r/g, '').split('\n');

  const t = {
    c1: parseCsv(submission?.run1?.clean, CLEAN_COLUMNS),
    r1: parseCsv(submission?.run1?.dailyRevenue, REVENUE_COLUMNS),
    c2: parseCsv(submission?.rerun?.clean, CLEAN_COLUMNS),
    r2: parseCsv(submission?.rerun?.dailyRevenue, REVENUE_COLUMNS),
  };
  const names = { c1: 'execução 1/clean', r1: 'execução 1/receita', c2: 'reexecução/clean', r2: 'reexecução/receita' };
  const criteria: Criterion[] = [];
  const add = (id: string, label: string, weight: number, score: number, evidence: string) =>
    criteria.push({ id, label, weight, score, passed: score >= 1, evidence });

  // 1. Esquema e tipos.
  {
    const problems: string[] = [];
    for (const k of ['c1', 'r1', 'c2', 'r2'] as const) {
      const tb = t[k];
      if ('error' in tb) problems.push(`${names[k]}: ${tb.error}`);
      else {
        const bad = k[0] === 'c' ? typeErrorsClean(tb.rows) : typeErrorsRevenue(tb.rows);
        if (bad) problems.push(`${names[k]}: ${bad} linha(s) com tipo inválido`);
      }
    }
    add('esquema', 'Colunas e tipos das saídas', 1, (4 - problems.length) / 4, problems.length ? problems.join('; ') : 'colunas e tipos corretos nos 4 arquivos');
  }

  const clean1 = rowsOf(t.c1);
  const expectedIds = new Set(ref.clean.map((s) => s.order_id));

  // 2. Linhas inválidas rejeitadas (crítico): order_id que só existe em linhas inválidas não pode aparecer.
  {
    const invalidOnly = new Set<string>();
    for (const r of ref.rejected) {
      const id = inputLines[r.line - 1]?.split(',')[0]?.trim();
      if (id && !expectedIds.has(id)) invalidOnly.add(id);
    }
    const leaked = [...new Set(clean1.map((r) => r.order_id))].filter((id) => invalidOnly.has(id));
    const ok = 'rows' in t.c1 && leaked.length === 0;
    add(
      'invalidas_rejeitadas',
      'Linhas inválidas fora do resultado limpo',
      2,
      ok ? 1 : 0,
      'error' in t.c1 ? 'clean da execução 1 ilegível' : ok ? 'nenhuma linha inválida no clean' : `${leaked.length} linha(s) inválida(s) no clean: ${sample(leaked)}`,
    );
  }

  // 3. Deduplicação (crítico): order_id único e, nos conflitos, a última ocorrência.
  {
    const dups = duplicatedIds(clean1);
    const counts = multiset(
      inputLines.slice(1).map((l) => l.split(',')[0]?.trim()).filter((x): x is string => !!x),
    );
    const byId = new Map(clean1.map((r) => [r.order_id, r]));
    const wrongVersion: string[] = [];
    for (const s of ref.clean) {
      if ((counts.get(s.order_id) ?? 0) < 2) continue;
      const got = byId.get(s.order_id);
      if (got && cleanKey(got) !== expectedCleanKey(s)) wrongVersion.push(s.order_id);
    }
    const ok = 'rows' in t.c1 && dups.length === 0 && wrongVersion.length === 0;
    const ev: string[] = [];
    if (dups.length) ev.push(`${dups.length} order_id duplicado(s): ${sample(dups)}`);
    if (wrongVersion.length) ev.push(`${wrongVersion.length} conflito(s) sem a última ocorrência: ${sample(wrongVersion)}`);
    add('deduplicacao', 'Duplicatas removidas (última ocorrência vence)', 2, ok ? 1 : 0, 'error' in t.c1 ? 'clean da execução 1 ilegível' : ev.join('; ') || 'sem duplicatas');
  }

  // 4. Registros limpos iguais ao esperado (crédito parcial).
  {
    const exp = new Set(ref.clean.map(expectedCleanKey));
    const got = clean1.map(cleanKey);
    const matched = new Set(got.filter((k) => exp.has(k))).size;
    const denom = Math.max(exp.size, got.length, 1);
    add(
      'registros_limpos',
      'Registros limpos corretos',
      3,
      matched / denom,
      `esperado ${exp.size} registros, recebido ${got.length}; ${matched} corretos`,
    );
  }

  // 5. Receita diária por (data, loja) (crédito parcial).
  {
    const got = rowsOf(t.r1);
    const gotMap = new Map(got.map((r) => [revKey(r), r]));
    let matched = 0;
    const wrong: string[] = [];
    for (const e of ref.dailyRevenue) {
      const g = gotMap.get(`${e.date}|${e.store_id}`);
      if (g && g.revenue_cents === String(e.revenue_cents) && g.orders === String(e.orders)) matched++;
      else wrong.push(`${e.date}/${e.store_id}`);
    }
    const denom = Math.max(ref.dailyRevenue.length, got.length, 1);
    add(
      'receita_diaria',
      'Receita diária por loja (centavos)',
      2,
      matched / denom,
      `esperado ${ref.dailyRevenue.length} grupos, recebido ${got.length}; ${matched} corretos` +
        (wrong.length ? `; divergentes: ${sample(wrong)}` : ''),
    );
  }

  // 6. Idempotência (crítico): reexecução igual à execução 1.
  {
    const ev: string[] = [];
    if ('error' in t.c1 || 'error' in t.c2 || 'error' in t.r1 || 'error' in t.r2) ev.push('arquivo(s) ilegível(is)');
    else {
      const c1 = rowsOf(t.c1).map(cleanKey);
      const c2 = rowsOf(t.c2).map(cleanKey);
      if (!sameMultiset(c1, c2)) ev.push(`clean: execução 1 tem ${c1.length} registros, reexecução ${c2.length}`);
      const d2 = duplicatedIds(rowsOf(t.c2));
      if (d2.length) ev.push(`${d2.length} order_id duplicado(s) após reexecução: ${sample(d2)}`);
      const rk = (r: Record<string, string>) => `${revKey(r)}|${r.revenue_cents}|${r.orders}`;
      if (!sameMultiset(rowsOf(t.r1).map(rk), rowsOf(t.r2).map(rk))) ev.push('receita diária mudou na reexecução');
    }
    add('idempotencia', 'Reexecução não duplica registros', 2, ev.length ? 0 : 1, ev.join('; ') || 'reexecução idêntica à execução 1');
  }

  const totalWeight = criteria.reduce((a, c) => a + c.weight, 0);
  const functionality = criteria.reduce((a, c) => a + c.weight * c.score, 0) / totalWeight;
  const criticalIds = ['invalidas_rejeitadas', 'deduplicacao', 'idempotencia'];
  const critical = criteria.filter((c) => criticalIds.includes(c.id)).map(({ id, label, passed }) => ({ id, label, passed }));
  return { criteria, functionality, critical };
}
