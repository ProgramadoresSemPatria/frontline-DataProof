import { describe, expect, it } from 'vitest';
import { canDecideAttempt, decisionSignals, readyScore } from './decision-readiness';
import { DEFAULT_POLICY } from './scoring';

const full = { functionality: 1, quality: { normalized: 1, evaluatorVersion: 'teste' }, defensePoints: 15,
  critical: [], policy: DEFAULT_POLICY };

describe('pré-condições da decisão', () => {
  it('exige envio final e recusa estados em andamento, encerrados ou com falha', () => {
    const sent = new Date('2026-12-10T00:00:00Z');
    expect(canDecideAttempt('in_progress', sent)).toBe(false);
    expect(canDecideAttempt('submitted')).toBe(false);
    expect(canDecideAttempt('submitted', sent)).toBe(true);
    expect(canDecideAttempt('awaiting_defense', sent)).toBe(true);
    expect(canDecideAttempt('infra_failure', sent)).toBe(false);
    expect(canDecideAttempt('approved', sent)).toBe(false);
    expect(canDecideAttempt('failed', sent)).toBe(false);
  });

  it('bloqueia política proposta, qualidade ausente, defesa inválida e nota de funcionamento fora do intervalo', () => {
    expect(readyScore({ ...full, policy: { ...DEFAULT_POLICY, status: 'proposal' } }).reason).toContain('Política');
    expect(readyScore({ ...full, quality: undefined }).reason).toContain('qualidade');
    expect(readyScore({ ...full, defensePoints: undefined }).reason).toContain('defesa');
    expect(readyScore({ ...full, functionality: -0.1 }).reason).toContain('desafio inválida');
    expect(readyScore({ ...full, functionality: 1.5 }).reason).toContain('desafio inválida');
    expect(readyScore({ ...full, functionality: Number.NaN }).reason).toContain('desafio inválida');
  });

  it('usa os três componentes e critérios críticos', () => {
    expect(readyScore(full).score?.total).toBe(100);
    expect(readyScore({ ...full, critical: [{ id: 'c1', label: 'Reexecução', passed: false }] }).score?.passed).toBe(false);
  });

  it('preserva sinais fracos sem promovê-los a fraude forte', () => {
    expect(decisionSignals([{ type: 'trocou_aba' }, { type: 'trocou_aba' }, { type: 'dois_rostos' }])).toEqual(['trocou_aba', 'dois_rostos']);
  });

});
