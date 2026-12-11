import { z } from 'zod';
import { EVENT_LABELS, type IntegrityEventType } from './integrity';
import { defenseQuoteOptions } from './defense-evaluation';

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
}).refine((value) => value.questions.length !== 2 || value.questions[0].questionId !== value.questions[1].questionId, 'Perguntas precisam ter IDs distintos.');

export type InterviewQuestions = z.infer<typeof interviewQuestionsSchema>;

/** Entrada da geração de perguntas da defesa consumida pela Frente B. */
export type InterviewSource = {
  excerpts: { file: string; text: string }[];
  criteria: { id: string; label: string; evidence: string }[];
};

export const followupQuestionSchema = z.object({
  questionId: z.literal('acompanhamento'),
  text: z.string().min(10).max(400),
  quote: z.string().min(4).max(160),
  deliveryQuote: z.string().min(1).max(160),
});
export type FollowupQuestion = z.infer<typeof followupQuestionSchema>;

export function followupQuoteOptions(transcripts: string[], excerpts: { text: string }[]) {
  const speech = defenseQuoteOptions(transcripts).filter(quote => quote.length >= 4 && quote.length <= 160).slice(0, 30);
  const delivery = [...new Set(excerpts.flatMap(item => item.text.split(/\r?\n/))
    .map(line => line.trim().slice(0, 160)).filter(Boolean))].slice(0, 30);
  return { speech, delivery };
}

/** Impede uma pergunta solta ou apoiada em evidência que o aluno nunca deu. */
export function parseFollowupQuestion(raw: unknown, transcripts: string[], excerpts: { text: string }[]): FollowupQuestion {
  const question = followupQuestionSchema.parse(raw);
  if (!transcripts.some(text => text.includes(question.quote))) throw new Error('Acompanhamento não cita a fala do aluno');
  if (!excerpts.some(item => item.text.includes(question.deliveryQuote))) throw new Error('Acompanhamento não cita a entrega');
  if (question.text.includes(question.quote) || question.text.includes(question.deliveryQuote)) return question;
  // O modelo pode parafrasear a evidência apesar de citar a fonte corretamente.
  // A âncora literal entra no texto exibido sem depender de uma segunda chamada.
  const prefix = `Você disse “${question.quote}”. `;
  return { ...question, text: `${prefix}${question.text.slice(0, 400 - prefix.length).trimEnd()}` };
}

/** A citação precisa existir literalmente nas respostas exportadas pela Frente A ou nos arquivos da entrega. */
export function parseInterviewQuestions(raw: unknown, source: InterviewSource): InterviewQuestions {
  const parsed = interviewQuestionsSchema.parse(raw);
  const excerpts = source.excerpts.map(x => x.text);
  if (parsed.questions.some(q => !excerpts.some(text => text.includes(q.quote)))) {
    throw new Error('Pergunta cita trecho que não consta da entrega');
  }
  if (parsed.questions[0].quote === parsed.questions[1].quote) {
    throw new Error('Perguntas precisam abordar trechos distintos');
  }
  return parsed;
}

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

/** O modelo escolhe o tipo; o detalhe auditável vem do evento do servidor. */
export function anchorDecisionEvidence(decision: Decision, events: readonly { type: IntegrityEventType; evidence?: string; at: Date }[]): Decision {
  return { ...decision, evidence: decision.evidence.map(item => {
    const event = events.find(e => e.type === item.type);
    if (!event) throw new Error('Evidência não consta dos eventos da tentativa');
    return { type: item.type, detail: `${EVENT_LABELS[event.type]} (${event.at.toISOString()})${event.evidence ? `: ${event.evidence}` : ''}` };
  }) };
}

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
