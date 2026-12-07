import { z } from 'zod';

/**
 * Frente B: contrato da saída da IA (perguntas da entrevista e decisão) e travas determinísticas.
 * A IA decide; estas regras só recusam decisões incoerentes com os sinais (ex.: aprovar com sinal forte).
 */
export const STRONG_SIGNALS = [
  'dois_rostos', 'identidade_divergente', 'ferramenta_proibida', 'camera_virtual',
  'acesso_remoto', 'entrevista_incoerente', 'envio_similar',
] as const;
export type StrongSignal = (typeof STRONG_SIGNALS)[number];
export const isStrongSignal = (type: string): type is StrongSignal => (STRONG_SIGNALS as readonly string[]).includes(type);

export const interviewQuestionsSchema = z.object({
  questions: z.array(z.object({
    text: z.string().min(10).max(400),
    /** Trecho real da resposta do candidato que motivou a pergunta. */
    quote: z.string().min(1),
    questionId: z.string().min(1),
  })).length(2),
});
export type InterviewQuestions = z.infer<typeof interviewQuestionsSchema>;

export const decisionSchema = z.object({
  outcome: z.enum(['aprovar', 'reprovar', 'anular']),
  reason: z.string().min(10),
  evidence: z.array(z.object({ type: z.string().min(1), detail: z.string().min(1) })),
  confidence: z.number().min(0).max(1),
  model: z.string().min(1),
  promptVersion: z.string().min(1),
});
export type Decision = z.infer<typeof decisionSchema>;

export type DecisionInput = { scorePassed: boolean; signals: string[] };

/** Lista os problemas da decisão frente aos fatos; vazio = decisão aceita. */
export function checkDecision(input: DecisionInput, d: Decision): string[] {
  const strong = input.signals.filter(isStrongSignal);
  const problems: string[] = [];
  if (d.outcome === 'aprovar' && !input.scorePassed) problems.push('Aprovação com nota ou requisito crítico reprovado');
  if (d.outcome === 'aprovar' && strong.length) problems.push(`Aprovação com sinal forte: ${strong.join(', ')}`);
  if (d.outcome === 'anular' && !strong.length) problems.push('Anulação sem sinal forte');
  if (d.outcome === 'anular' && !d.evidence.some(e => isStrongSignal(e.type))) problems.push('Anulação sem evidência de sinal forte');
  if (d.outcome === 'reprovar' && input.scorePassed && !strong.length) problems.push('Reprovação com nota aprovada e sem sinal forte');
  return problems;
}
