import { describe, expect, it } from 'vitest';
import { decisionSignals, readyScore } from './decision-readiness';
import { DEFAULT_POLICY } from './scoring';
import { anchorDecisionEvidence, checkDecision, type Decision } from './decision';

const approved = { ...DEFAULT_POLICY, status: 'approved' as const };
const full = { functionality: 1, quality: { normalized: 1, evaluatorVersion: 'teste' }, defensePoints: 15,
  critical: [], policy: approved };

describe('pré-condições da decisão', () => {
  it('bloqueia política proposta e qualidade ausente em vez de inventar nota', () => {
    expect(readyScore({ ...full, policy: DEFAULT_POLICY }).reason).toContain('Política');
    expect(readyScore({ ...full, quality: undefined }).reason).toContain('qualidade');
    expect(readyScore({ ...full, defensePoints: undefined }).reason).toContain('defesa');
  });

  it('usa os três componentes e critérios críticos', () => {
    expect(readyScore(full).score?.total).toBe(100);
    expect(readyScore({ ...full, critical: [{ id: 'c1', label: 'Reexecução', passed: false }] }).score?.passed).toBe(false);
  });

  it('preserva sinais fracos sem promovê-los a fraude forte', () => {
    expect(decisionSignals([{ type: 'trocou_aba' }, { type: 'trocou_aba' }, { type: 'dois_rostos' }])).toEqual(['trocou_aba', 'dois_rostos']);
  });

  it('aceita honesto com alerta fraco e recusa anulá-lo', () => {
    const facts = { scorePassed: true, signals: decisionSignals([{ type: 'trocou_aba' }]) };
    const decision: Decision = { outcome: 'aprovar', reason: 'Nota suficiente e defesa coerente.', evidence: [],
      confidence: 0.9, model: 'teste', promptVersion: 'v1' };
    expect(checkDecision(facts, decision)).toEqual([]);
    expect(checkDecision(facts, { ...decision, outcome: 'anular' })).toHaveLength(2);
  });

  it('reprova nota baixa sem evento e sem evidência inventada', () => {
    const score = readyScore({ ...full, functionality: 0, quality: { normalized: 0, evaluatorVersion: 'teste' }, defensePoints: 0 }).score!;
    const decision: Decision = { outcome: 'reprovar', reason: `Nota ${score.total} abaixo do corte.`, evidence: [],
      confidence: 0.9, model: 'teste', promptVersion: 'v1' };
    expect(score.passed).toBe(false);
    expect(checkDecision({ scorePassed: score.passed, signals: [] }, decision)).toEqual([]);
    expect(anchorDecisionEvidence(decision, [])).toEqual(decision);
  });

  it('aceita anulação simulada por dois rostos com evidência registrada', () => {
    const facts = { scorePassed: true, signals: decisionSignals([{ type: 'dois_rostos' }]) };
    const decision: Decision = { outcome: 'anular', reason: 'Mais de uma pessoa apareceu na câmera.',
      evidence: [{ type: 'dois_rostos', detail: '2 rostos' }], confidence: 0.9, model: 'teste', promptVersion: 'v1' };
    expect(checkDecision(facts, decision)).toEqual([]);
    const anchored = anchorDecisionEvidence(decision, [{ type: 'dois_rostos', evidence: '2 rostos', at: new Date('2026-12-08T12:00:00Z') }]);
    expect(anchored.evidence[0].detail).toContain('2026-12-08T12:00:00.000Z');
    expect(anchored.evidence[0].detail).toContain('2 rostos');
    expect(() => anchorDecisionEvidence(decision, [{ type: 'trocou_aba', at: new Date() }])).toThrow();
  });
});
