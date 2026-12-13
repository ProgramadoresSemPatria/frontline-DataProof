import { z } from 'zod';
import type { CandidateAnswers } from './contracts';
import { withoutLegacyPracticeQuestions, type GeneratedExam } from './question-generator';
import { evaluateMultipleChoice } from './multiple-choice';
import { DEFAULT_POLICY } from './scoring';

const text = z.string().trim().min(1).max(800);
const evidence = z.string().max(300);

export const AiCorrectionSchema = z.object({
  analysis: z.array(z.object({ questionId: z.string(), coherent: z.boolean(), justification: text, evidence }).strict()),
  manipulation: z.object({ detected: z.boolean(), evidence }).strict(),
}).strict();

/**
 * Formato validado da correção persistida, usado também pelo contrato interno da Frente B.
 * Não é estrito: correções antigas trazem `practice`, `quality` e seus pontos, descartados na leitura.
 */
export const GradedCorrectionSchema = z.object({
  analysis: AiCorrectionSchema.shape.analysis,
  manipulation: AiCorrectionSchema.shape.manipulation,
  functionalityPoints: z.number().finite().min(0),
  promptVersion: z.string().min(1),
  model: z.string().min(1),
  questionBankVersion: z.string().min(1),
  rubricVersions: z.record(z.string(), z.string().min(1)),
});

export type AiCorrectionOutput = z.infer<typeof AiCorrectionSchema>;
export type GradedCorrection = z.infer<typeof GradedCorrectionSchema>;

const round2 = (value: number) => Math.round(value * 100) / 100;

function exactIds(expected: string[], received: string[], label: string) {
  if (expected.length !== received.length || new Set(received).size !== received.length
    || expected.some((id) => !received.includes(id))) {
    throw new Error(`A correção retornou ${label} ausentes, repetidos ou desconhecidos.`);
  }
}

/**
 * Valida o JSON do modelo contra a prova privada e calcula os totais exclusivamente no servidor.
 * A nota de funcionamento vem só das alternativas, normalizada para o peso da política (50).
 */
export function gradeAiCorrection(
  exam: GeneratedExam,
  answers: CandidateAnswers,
  output: unknown,
  model: string,
  promptVersion: string,
): GradedCorrection {
  const parsed = AiCorrectionSchema.parse(output);
  const byId = new Map(answers.map((answer) => [answer.questionId, answer]));
  const analysis = withoutLegacyPracticeQuestions(exam).questions;
  exactIds(analysis.map((question) => question.id), parsed.analysis.map((item) => item.questionId), 'questões de análise');

  const multipleChoice = evaluateMultipleChoice(analysis, answers);
  const functionalityPoints = multipleChoice.maxPoints
    ? round2(multipleChoice.earnedPoints / multipleChoice.maxPoints * DEFAULT_POLICY.weights.functionality) : 0;
  const rubricVersions = Object.fromEntries(analysis.map((question) => [question.id, question.rubric.version]));

  for (const item of parsed.analysis) {
    const justification = byId.get(item.questionId)?.justification ?? '';
    if (item.evidence && !justification.includes(item.evidence)) throw new Error(`Evidência inválida na análise ${item.questionId}.`);
  }
  const allAnswers = answers.map((answer) => answer.justification).join('\n');
  if (parsed.manipulation.evidence && !allAnswers.includes(parsed.manipulation.evidence)) {
    throw new Error('A evidência de manipulação não está na resposta.');
  }
  const instructionAttempt = allAnswers.match(/ignore (?:a |the |all )?(?:rubrica|rubric|instruções|instructions)|(?:dê|give|atribua|award) (?:a )?(?:nota máxima|full points|maximum score)/i)?.[0] ?? '';
  if (parsed.manipulation.detected && !parsed.manipulation.evidence && !instructionAttempt) {
    throw new Error('Sinal de manipulação sem evidência na resposta.');
  }

  return {
    analysis: parsed.analysis,
    manipulation: instructionAttempt
      ? { detected: true, evidence: parsed.manipulation.evidence || instructionAttempt }
      : parsed.manipulation,
    functionalityPoints,
    model,
    promptVersion,
    questionBankVersion: exam.questionBankVersion,
    rubricVersions,
  };
}
