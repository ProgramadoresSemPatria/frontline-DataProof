/**
 * Estados da correção por IA de uma tentativa enviada.
 * Falha da API ou da infraestrutura é `infra_failure`: recuperável, nunca penaliza o aluno,
 * e volta para a fila (`infra_failure → queued`) para um novo processamento.
 * `pending` e `error` são nomes antigos já gravados no banco, lidos como `queued` e `infra_failure`.
 */
export const AI_CORRECTION_STATUSES = ['queued', 'completed', 'infra_failure'] as const;
export type AiCorrectionStatus = (typeof AI_CORRECTION_STATUSES)[number];
export type StoredAiCorrectionStatus = AiCorrectionStatus | 'pending' | 'error';

const NEXT: Record<AiCorrectionStatus, readonly AiCorrectionStatus[]> = {
  queued: ['completed', 'infra_failure'],
  infra_failure: ['queued'],
  completed: [],
};

export class InvalidAiCorrectionTransitionError extends Error {
  constructor(public readonly from: AiCorrectionStatus, public readonly to: AiCorrectionStatus) {
    super(`Transição inválida da correção: ${from} → ${to}`);
  }
}

export function normalizeAiCorrectionStatus(status: StoredAiCorrectionStatus): AiCorrectionStatus {
  if (status === 'pending') return 'queued';
  if (status === 'error') return 'infra_failure';
  return status;
}

export const canTransitionAiCorrection = (from: StoredAiCorrectionStatus, to: AiCorrectionStatus) =>
  NEXT[normalizeAiCorrectionStatus(from)].includes(to);

export function transitionAiCorrection(from: StoredAiCorrectionStatus, to: AiCorrectionStatus): AiCorrectionStatus {
  const current = normalizeAiCorrectionStatus(from);
  if (!NEXT[current].includes(to)) throw new InvalidAiCorrectionTransitionError(current, to);
  return to;
}

/** Valores gravados que podem sair de um estado (inclui os nomes antigos), para filtros atômicos no banco. */
export function storedStatusesOf(status: AiCorrectionStatus): StoredAiCorrectionStatus[] {
  if (status === 'queued') return ['queued', 'pending'];
  if (status === 'infra_failure') return ['infra_failure', 'error'];
  return [status];
}
