import { describe, expect, it } from 'vitest';
import { DEFAULT_POLICY, computeScore, type ScoringPolicy } from './scoring';

const all = (v: number) => ({ functionality: v, quality: v, defense: v });

describe('nota final: funcionamento 50, qualidade 15, defesa 15', () => {
  it('tudo 100% dá 100 (80 de 80 pontos) e registra versão e status da política', () => {
    const r = computeScore(all(1), []);
    expect(r).toMatchObject({ total: 100, maxPoints: 80, passed: true, policyStatus: 'approved', policyVersion: DEFAULT_POLICY.version });
    expect(r.points).toEqual({ functionality: 50, quality: 15, defense: 15 });
  });
  it('usa a política aprovada com pesos, corte e mínimos publicados', () => {
    expect(DEFAULT_POLICY.version).toBe('2026-12-politica-aprovada-v1');
    expect(DEFAULT_POLICY).toMatchObject({
      status: 'approved',
      weights: { functionality: 50, quality: 15, defense: 15 },
      passScore: 75,
      minimumPerComponent: { functionality: 0.5, quality: 0.5, defense: 0.5 },
    });
  });
  it('aprova no corte exato de 75 e reprova abaixo dele', () => {
    expect(computeScore(all(0.75), []).passed).toBe(true);
    const belowCutoff = computeScore(all(0.74), []);
    expect(belowCutoff.passed).toBe(false);
    expect(belowCutoff.reasons).toContain('Nota 74 abaixo do corte 75');
  });
  it('exemplo reproduzível: 0.9/0.7/0.6 → 45 + 10.5 + 9 = 64.5 de 80 = 80.63', () => {
    const r = computeScore({ functionality: 0.9, quality: 0.7, defense: 0.6 }, []);
    expect(r.total).toBe(80.63);expect(r.passed).toBe(true);
  });
  it('critério crítico aprovado não bloqueia e reprovado prevalece mesmo com nota alta', () => {
    expect(computeScore(all(1), [{ id: 'idem', label: 'reexecução sem duplicar', passed: true }]).passed).toBe(true);
    const r = computeScore(all(1), [{ id: 'idem', label: 'reexecução sem duplicar', passed: false }]);
    expect(r.passed).toBe(false);expect(r.reasons).toContain('Requisito crítico não atendido: reexecução sem duplicar');
  });
  it('mínimo por componente: não aprova só explicando, sem a entrega funcionar', () => {
    const r = computeScore({ functionality: 0.49, quality: 1, defense: 1 }, []);
    expect(r.passed).toBe(false);
    expect(r.reasons.some(x => x.includes('funcionamento do desafio prático'))).toBe(true);
  });
  it('valores fora de 0–1 são limitados e peso ou corte inválidos são recusados', () => {
    expect(computeScore(all(2), []).total).toBe(100);
    const bad: ScoringPolicy = { ...DEFAULT_POLICY, weights: { functionality: 50, quality: 0, defense: 15 } };
    expect(() => computeScore(all(1), [], bad)).toThrow(/positivo/);
    expect(() => computeScore(all(1), [], { ...DEFAULT_POLICY, passScore: -1 })).toThrow(/corte/);
    expect(() => computeScore(all(1), [], { ...DEFAULT_POLICY, passScore: 101 })).toThrow(/corte/);
  });
});
