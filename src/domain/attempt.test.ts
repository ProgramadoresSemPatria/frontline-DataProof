import { describe, expect, it } from 'vitest';
import { ATTEMPT_STATES, InvalidTransitionError, canTransition, decisionState, transition } from './attempt';

describe('estados da tentativa', () => {
  it('segue o fluxo principal até aprovação', () => {
    let s = transition('created', 'in_progress');
    for (const next of ['submitted', 'queued', 'evaluating', 'awaiting_defense', 'approved'] as const) s = transition(s, next);
    expect(s).toBe('approved');
  });
  it('falha de infraestrutura volta para a fila, não vira reprovação', () => {
    expect(transition('evaluating', 'infra_failure')).toBe('infra_failure');
    expect(transition('infra_failure', 'queued')).toBe('queued');
    expect(canTransition('infra_failure', 'failed')).toBe(false);
  });
  it('estados finais não saem do lugar e saltos são recusados', () => {
    for (const s of ATTEMPT_STATES) expect(canTransition('approved', s)).toBe(s === 'awaiting_review');
    expect(() => transition('created', 'approved')).toThrow(InvalidTransitionError);
    expect(() => transition('in_progress', 'evaluating')).toThrow(/in_progress → evaluating/);
  });
  it('desclassificação encerra a tentativa e impede envio ou transições posteriores', () => {
    expect(transition('in_progress', 'disqualified')).toBe('disqualified');
    expect(canTransition('disqualified', 'submitted')).toBe(false);
    expect(canTransition('disqualified', 'failed')).toBe(false);
  });
  it('a decisão leva a prova enviada a aprovada, reprovada ou revisão humana', () => {
    expect(transition('submitted', decisionState('aprovar'))).toBe('approved');
    expect(transition('submitted', decisionState('reprovar'))).toBe('failed');
    expect(transition('submitted', decisionState('anular'))).toBe('awaiting_review');
    expect(() => transition('submitted', 'disqualified')).toThrow(InvalidTransitionError);
  });
  it('contestação reabre a decisão só para revisão humana, que fecha em aprovada ou reprovada', () => {
    for (const s of ['approved', 'failed'] as const) {
      expect(transition(s, 'awaiting_review')).toBe('awaiting_review');
      for (const other of ATTEMPT_STATES) if (other !== 'awaiting_review') expect(canTransition(s, other)).toBe(false);
    }
    expect(transition('awaiting_review', decisionState('aprovar', true))).toBe('approved');
    expect(transition('awaiting_review', decisionState('reprovar', true))).toBe('failed');
    expect(transition('awaiting_review', decisionState('anular', true))).toBe('failed');
  });
});
