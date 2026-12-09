import { describe, expect, it } from 'vitest';
import { deriveSeed, generateBatch, generateBatchDetailed } from './dataset';
import { CLEAN_COLUMNS, REVENUE_COLUMNS, runReference, type ReferenceResult } from './reference';
import { evaluateSubmission, toPublicEvaluation, type Evaluation, type Submission } from './evaluate';

/** Serializa a saída da referência em CSV, como um candidato faria. */
function toCsv(ref: ReferenceResult) {
  const clean = [CLEAN_COLUMNS.join(','), ...ref.clean.map((s) => CLEAN_COLUMNS.map((c) => s[c]).join(','))].join('\n') + '\n';
  const dailyRevenue =
    [REVENUE_COLUMNS.join(','), ...ref.dailyRevenue.map((r) => REVENUE_COLUMNS.map((c) => r[c]).join(','))].join('\n') + '\n';
  return { clean, dailyRevenue };
}
const both = (run: { clean: string; dailyRevenue: string }): Submission => ({ run1: run, rerun: run });
const crit = (e: ReturnType<typeof evaluateSubmission>, id: string) => e.criteria.find((c) => c.id === id)!;

const seed = deriveSeed('segredo-de-teste', 'tentativa-1');
const csv = generateBatch(seed);
const ref = runReference(csv);

describe('gerador', () => {
  it('é determinístico e varia por seed', () => {
    expect(generateBatch(seed)).toBe(csv);
    expect(generateBatch(deriveSeed('segredo-de-teste', 'tentativa-2'))).not.toBe(csv);
    expect(deriveSeed('a', 'b')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('injeta cada tipo de defeito', () => {
    for (const s of ['x', 'y', seed]) {
      const { csv: c, stats } = generateBatchDetailed(s);
      expect(stats.exactDuplicates).toBeGreaterThan(0);
      expect(stats.conflictingDuplicates).toBeGreaterThan(0);
      expect(stats.noisyValidRows).toBeGreaterThan(0);
      for (const n of Object.values(stats.invalid)) expect(n).toBeGreaterThan(0);
      const r = runReference(c);
      const totalInvalid = Object.values(stats.invalid).reduce((a, b) => a + b, 0);
      expect(r.rejected).toHaveLength(totalInvalid);
      expect(r.clean).toHaveLength(stats.baseRows);
      expect(stats.totalRows).toBe(stats.baseRows + stats.exactDuplicates + stats.conflictingDuplicates + totalInvalid);
    }
  });
});

describe('avaliador', () => {
  it('solução de referência tira 1 e passa nos críticos', () => {
    const e = evaluateSubmission(csv, both(toCsv(ref)));
    expect(e.functionality).toBe(1);
    expect(e.critical.every((c) => c.passed)).toBe(true);
  });

  it('(a) manter duplicatas falha na deduplicação', () => {
    // Valida, mas não deduplica: mantém todas as ocorrências válidas.
    const all = runReference(csv.split('\n').map((l, i) => (i === 0 ? l : l.replace(/^([^,]*)/, `$1#${i}`))).join('\n'));
    const clean = all.clean.map((s) => ({ ...s, order_id: s.order_id.split('#')[0] }));
    const e = evaluateSubmission(csv, both(toCsv({ ...ref, clean })));
    expect(crit(e, 'deduplicacao').passed).toBe(false);
    expect(crit(e, 'deduplicacao').evidence).toMatch(/duplicado/);
    expect(crit(e, 'invalidas_rejeitadas').passed).toBe(true);
  });

  it('(b) manter inválidas falha na rejeição', () => {
    const lines = csv.split('\n');
    const extra = ref.rejected.map((r) => {
      const f = lines[r.line - 1].split(',');
      return { ...ref.clean[0], order_id: f[0] };
    });
    const e = evaluateSubmission(csv, both(toCsv({ ...ref, clean: [...ref.clean, ...extra] })));
    expect(crit(e, 'invalidas_rejeitadas').passed).toBe(false);
    expect(crit(e, 'deduplicacao').passed).toBe(true);
    expect(crit(e, 'registros_limpos').score).toBeLessThan(1);
  });

  it('(c) reexecução que anexa duplica e falha na idempotência', () => {
    const run1 = toCsv(ref);
    const rerunClean = run1.clean + ref.clean.map((s) => CLEAN_COLUMNS.map((c) => s[c]).join(',')).join('\n') + '\n';
    const e = evaluateSubmission(csv, { run1, rerun: { clean: rerunClean, dailyRevenue: run1.dailyRevenue } });
    expect(crit(e, 'idempotencia').passed).toBe(false);
    expect(crit(e, 'deduplicacao').passed).toBe(true);
    expect(e.critical.find((c) => c.id === 'idempotencia')!.passed).toBe(false);
  });

  it('(d) receita em reais float falha na receita', () => {
    const dailyRevenue = ref.dailyRevenue.map((r) => ({
      ...r,
      revenue_cents: Math.round(ref.clean.filter((s) => s.order_date === r.date && s.store_id === r.store_id)
        .reduce((a, s) => a + s.quantity * (s.unit_price_cents / 100), 0)),
    }));
    const e = evaluateSubmission(csv, both(toCsv({ ...ref, dailyRevenue })));
    expect(crit(e, 'receita_diaria').score).toBeLessThan(0.1);
    expect(crit(e, 'registros_limpos').passed).toBe(true);
    expect(e.critical.every((c) => c.passed)).toBe(true);
  });

  it('não revela chaves esperadas dos grupos de receita em evidências de divergência', () => {
    const run = toCsv(ref);
    const e = evaluateSubmission(csv, both({ ...run, dailyRevenue: `${REVENUE_COLUMNS.join(',')}\n` }));
    const evidence = crit(e, 'receita_diaria').evidence;

    expect(crit(e, 'receita_diaria').passed).toBe(false);
    expect(ref.dailyRevenue.some(({ date, store_id }) => evidence.includes(`${date}/${store_id}`))).toBe(false);
  });

  it('remove chaves de referência de evidências antigas antes de exibi-las', () => {
    const expectedKey = `${ref.dailyRevenue[0].date}/${ref.dailyRevenue[0].store_id}`;
    const oldEvaluation: Evaluation = {
      criteria: [{
        id: 'receita_diaria', label: 'Receita diária', weight: 2, passed: false, score: 0.5,
        evidence: `divergentes: ${expectedKey}`,
      }],
      functionality: 0.5,
      critical: [],
    };

    expect(toPublicEvaluation(oldEvaluation).criteria[0].evidence).not.toContain(expectedKey);
  });

  it('(e) colunas erradas falham no esquema', () => {
    const run = toCsv(ref);
    const bad = { clean: run.clean.replace('total_cents', 'total'), dailyRevenue: run.dailyRevenue };
    const e = evaluateSubmission(csv, both(bad));
    expect(crit(e, 'esquema').passed).toBe(false);
    expect(crit(e, 'esquema').evidence).toMatch(/total_cents/);
    expect(e.functionality).toBeLessThan(0.5);
  });

  it('tolera ordem de colunas, espaços e CRLF', () => {
    const cols = [...CLEAN_COLUMNS].reverse();
    const clean = [cols.join(' , '), ...ref.clean.map((s) => cols.map((c) => ` ${s[c]} `).join(','))].join('\r\n') + '\r\n';
    const e = evaluateSubmission(csv, both({ clean, dailyRevenue: toCsv(ref).dailyRevenue }));
    expect(e.functionality).toBe(1);
  });

  it('entrada gigante vira falha de critério, sem exceção', () => {
    const huge = 'x'.repeat(2 * 1024 * 1024 + 1);
    const manyLines = toCsv(ref).clean + 'a\n'.repeat(20_001);
    const e = evaluateSubmission(csv, { run1: { clean: huge, dailyRevenue: huge }, rerun: { clean: manyLines, dailyRevenue: '' } });
    expect(crit(e, 'esquema').evidence).toMatch(/2 MB/);
    expect(crit(e, 'esquema').evidence).toMatch(/20000 linhas/);
    expect(e.critical.every((c) => !c.passed)).toBe(true);
    expect(e.functionality).toBe(0);
  });
});
