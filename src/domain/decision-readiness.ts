import { computeScore, type CriticalCheck, type ScoringPolicy, type ScoreResult } from './scoring';
import type { IntegrityEventType } from './integrity';
import type { AttemptState } from './attempt';

/** Só uma prova enviada e ainda em avaliação pode receber nova decisão. */
export function canDecideAttempt(state: AttemptState, submittedAt?: Date): boolean {
  return Boolean(submittedAt) && ['submitted', 'queued', 'evaluating', 'awaiting_defense', 'awaiting_review'].includes(state);
}

export type DecisionInput = {
  functionality: number;
  defensePoints?: number;
  critical: CriticalCheck[];
  policy: ScoringPolicy;
};

export function readyScore(input: DecisionInput): { score?: ScoreResult; reason?: string } {
  if (input.policy.status !== 'approved') return { reason: 'Política de nota ainda não aprovada.' };
  if (input.defensePoints === undefined || !Number.isInteger(input.defensePoints) || input.defensePoints < 0 || input.defensePoints > 15) {
    return { reason: 'Avaliação da defesa ainda não concluída.' };
  }
  if (!Number.isFinite(input.functionality) || input.functionality < 0 || input.functionality > 1) return { reason: 'Nota das questões de análise inválida.' };
  return { score: computeScore({ functionality: input.functionality, defense: input.defensePoints / 15 }, input.critical, input.policy) };
}

/** Preserva os tipos de evento da tentativa para auditoria. */
export function decisionSignals(events: readonly { type: IntegrityEventType }[]): string[] {
  return [...new Set(events.map(event => event.type))];
}
