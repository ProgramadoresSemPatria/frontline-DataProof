/**
 * Estados da tentativa (ver docs/product.md). Falha de infraestrutura é recuperável e separada da reprovação.
 * Toda transição passa por `transition`, que recusa saltos não previstos.
 */
export const ATTEMPT_STATES = [
  'created', 'in_progress', 'submitted', 'queued', 'evaluating', 'awaiting_defense',
  'awaiting_review', 'infra_failure', 'approved', 'failed', 'disqualified',
] as const;
export type AttemptState = (typeof ATTEMPT_STATES)[number];

const NEXT: Record<AttemptState, readonly AttemptState[]> = {
  created: ['in_progress'],
  in_progress: ['submitted', 'disqualified'],
  submitted: ['queued'],
  queued: ['evaluating', 'infra_failure'],
  evaluating: ['awaiting_defense', 'awaiting_review', 'failed', 'infra_failure'],
  awaiting_defense: ['awaiting_review', 'approved', 'failed', 'infra_failure'],
  awaiting_review: ['approved', 'failed'],
  // Falha da plataforma volta para a fila sem penalizar o aluno.
  infra_failure: ['queued'],
  approved: [],
  failed: [],
  disqualified: [],
};

export const FINAL_STATES: readonly AttemptState[] = ['approved', 'failed', 'disqualified'];

export class InvalidTransitionError extends Error {
  constructor(public readonly from: AttemptState, public readonly to: AttemptState) {
    super(`Transição inválida: ${from} → ${to}`);
  }
}

export const canTransition = (from: AttemptState, to: AttemptState) => NEXT[from].includes(to);

export function transition(from: AttemptState, to: AttemptState): AttemptState {
  if (!canTransition(from, to)) throw new InvalidTransitionError(from, to);
  return to;
}

export const STATE_LABEL: Record<AttemptState, string> = {
  created: 'Criada',
  in_progress: 'Em andamento',
  submitted: 'Entregue',
  queued: 'Na fila',
  evaluating: 'Em avaliação',
  awaiting_defense: 'Aguardando defesa',
  awaiting_review: 'Aguardando revisão',
  infra_failure: 'Falha da plataforma (será reprocessada)',
  approved: 'Aprovada',
  failed: 'Reprovada',
  disqualified: 'Desclassificada',
};
