import { z } from 'zod';

/**
 * Frente B: contrato da saída da IA (perguntas da entrevista e decisão) e travas da decisão.
 * A IA decide; as travas só recusam decisões que contradizem os fatos da tentativa.
 */

/** Sinais que, sozinhos, justificam anular. Os demais só somam risco. */
export const STRONG_SIGNALS = [
  'dois_rostos',
  'identidade_divergente',
  'ferramenta_proibida',
  'camera_virtual',
  'acesso_remoto',
  'entrevista_incoerente',
  'envio_similar',
] as const;

export type StrongSignal = (typeof STRONG_SIGNALS)[number];

const isStrongSignal = (type: string): type is StrongSignal =>
  (STRONG_SIGNALS as readonly string[]).includes(type);

// Saída da IA

const interviewQuestion = z.object({
  questionId: z.string().min(1),
  text: z.string().min(10).max(400),
  /** Trecho real da resposta do candidato: prova que a pergunta é sobre a prova dele. */
  quote: z.string().min(1),
});

export const interviewQuestionsSchema = z.object({
  questions: z.array(interviewQuestion).length(2),
});

export type InterviewQuestions = z.infer<typeof interviewQuestionsSchema>;

const evidenceItem = z.object({
  type: z.string().min(1),
  detail: z.string().min(1),
});

export const decisionSchema = z.object({
  outcome: z.enum(['aprovar', 'reprovar', 'anular']),
  reason: z.string().min(10),
  evidence: z.array(evidenceItem),
  confidence: z.number().min(0).max(1),
  model: z.string().min(1),
  promptVersion: z.string().min(1),
});

export type Decision = z.infer<typeof decisionSchema>;

// Travas

export type DecisionFacts = {
  scorePassed: boolean;
  signals: string[];
};

/** Problemas da decisão frente aos fatos; lista vazia = decisão aceita. */
export function checkDecision(facts: DecisionFacts, decision: Decision): string[] {
  const strongSignals = facts.signals.filter(isStrongSignal);
  const hasStrongSignal = strongSignals.length > 0;
  const problems: string[] = [];

  switch (decision.outcome) {
    case 'aprovar':
      if (!facts.scorePassed) problems.push('Aprovação com nota ou requisito crítico reprovado');
      if (hasStrongSignal) problems.push(`Aprovação com sinal forte: ${strongSignals.join(', ')}`);
      break;

    case 'anular':
      if (!hasStrongSignal) problems.push('Anulação sem sinal forte');
      // A evidência precisa ser de um sinal forte que a tentativa realmente registrou, não um inventado pela IA.
      if (!decision.evidence.some(e => strongSignals.includes(e.type as StrongSignal))) problems.push('Anulação sem evidência de sinal forte registrado');
      break;

    case 'reprovar':
      if (facts.scorePassed && !hasStrongSignal) problems.push('Reprovação com nota aprovada e sem sinal forte');
      break;
  }

  return problems;
}
