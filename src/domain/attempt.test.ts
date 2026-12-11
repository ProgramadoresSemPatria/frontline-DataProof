import { describe, expect, it } from 'vitest';
import { ATTEMPT_STATES, InvalidTransitionError, canTransition, transition } from './attempt';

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
    for (const s of ATTEMPT_STATES) expect(canTransition('approved', s)).toBe(false);
    expect(() => transition('created', 'approved')).toThrow(InvalidTransitionError);
    expect(() => transition('in_progress', 'evaluating')).toThrow(/in_progress → evaluating/);
  });
  it('desclassificação encerra a tentativa e impede envio ou transições posteriores', () => {
    expect(transition('in_progress', 'disqualified')).toBe('disqualified');
    expect(canTransition('disqualified', 'submitted')).toBe(false);
    expect(canTransition('disqualified', 'failed')).toBe(false);
  });
});
