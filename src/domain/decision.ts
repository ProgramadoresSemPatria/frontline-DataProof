import { z } from 'zod';
import { EVENT_LABELS, type IntegrityEventType } from './integrity';
import { defenseQuoteOptions } from './defense-evaluation';

import type { ScoreResult } from './scoring';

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

export const SERVER_DECISION_MODEL = 'regra-servidor';
const RULE_VERSION = 'decisao-deterministica-v1';

/** A nota já incorpora o corte, mínimos por componente e requisitos críticos da política. */
export function resolveDecision(score: ScoreResult, events: readonly { type: IntegrityEventType; at: Date }[]): Decision {
  const strongSignal = events.find(event => event.type === 'dois_rostos');
  const metadata = { model: SERVER_DECISION_MODEL, promptVersion: RULE_VERSION, confidence: 1 };
  if (strongSignal) return {
    ...metadata,
    outcome: 'anular',
    reason: 'A tentativa registrou detecção de mais de um rosto durante a prova.',
    evidence: [{ type: strongSignal.type, detail: `${EVENT_LABELS[strongSignal.type]} (${strongSignal.at.toISOString()})` }],
  };
  const similaritySignal = events.find(event => event.type === 'envio_similar');
  const evidence = similaritySignal
    ? [{ type: similaritySignal.type, detail: `${EVENT_LABELS[similaritySignal.type]} (${similaritySignal.at.toISOString()})` }]
    : [];
  return {
    ...metadata,
    outcome: score.passed ? 'aprovar' : 'reprovar',
    reason: score.passed ? 'A nota atingiu o corte e os requisitos da política de avaliação.' : score.reasons.join('. ') + '.',
    evidence,
  };
}
