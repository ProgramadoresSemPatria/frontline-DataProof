import { z } from 'zod';
import { computeScore, type CriticalCheck, type ScoringPolicy, type ScoreResult } from './scoring';
import type { IntegrityEventType } from './integrity';
import type { AttemptState } from './attempt';

/** Só uma prova enviada e ainda em avaliação pode receber nova decisão. */
export function canDecideAttempt(state: AttemptState, submittedAt?: Date): boolean {
  return Boolean(submittedAt) && ['submitted', 'queued', 'evaluating', 'awaiting_defense', 'awaiting_review'].includes(state);
}

/** A revisão de qualidade ainda depende da frente A; ausência nunca vira zero por conveniência. */
export const qualityAssessmentSchema = z.object({
  normalized: z.number().min(0).max(1),
  evaluatorVersion: z.string().min(1),
}).strict();
export type QualityAssessment = z.infer<typeof qualityAssessmentSchema>;

export type DecisionInput = {
  functionality: number;
  quality?: QualityAssessment;
  defensePoints?: number;
  critical: CriticalCheck[];
  policy: ScoringPolicy;
};

export function readyScore(input: DecisionInput): { score?: ScoreResult; reason?: string } {
  if (input.policy.status !== 'approved') return { reason: 'Política de nota ainda não aprovada.' };
  if (!input.quality || !qualityAssessmentSchema.safeParse(input.quality).success) return { reason: 'Revisão de qualidade técnica ainda não concluída.' };
  if (input.defensePoints === undefined || !Number.isInteger(input.defensePoints) || input.defensePoints < 0 || input.defensePoints > 15) {
    return { reason: 'Avaliação da defesa ainda não concluída.' };
  }
  if (!Number.isFinite(input.functionality) || input.functionality < 0 || input.functionality > 1) return { reason: 'Nota do desafio inválida.' };
  return { score: computeScore({ functionality: input.functionality, quality: input.quality.normalized,
    defense: input.defensePoints / 15 }, input.critical, input.policy) };
}

/** Somente dois rostos é sinal forte detectável hoje; os outros eventos são riscos, não prova de fraude. */
export function decisionSignals(events: readonly { type: IntegrityEventType }[]): string[] {
  return [...new Set(events.map(event => event.type))];
}
