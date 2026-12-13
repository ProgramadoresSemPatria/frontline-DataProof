import { z } from 'zod';
import type { CandidateAnswers, Rubric } from './contracts';
import type { GeneratedExam } from './question-generator';
import { evaluateMultipleChoice } from './multiple-choice';

const text = z.string().trim().min(1).max(800);
const evidence = z.string().max(300);
const criterion = z.object({ id: z.string(), points: z.number().finite().min(0), justification: text, evidenceLine: z.number().int().min(0) }).strict();
const resolvedCriterion = criterion.extend({ evidence });

export const AiCorrectionSchema = z.object({
  practice: z.array(z.object({ questionId: z.string(), criteria: z.array(criterion) }).strict()),
  quality: z.object({ criteria: z.array(criterion) }).strict(),
  analysis: z.array(z.object({ questionId: z.string(), coherent: z.boolean(), justification: text, evidence }).strict()),
  manipulation: z.object({ detected: z.boolean(), evidence }).strict(),
}).strict();

/** Formato validado da correção persistida, usado também pelo contrato interno da Frente B. */
export const GradedCorrectionSchema = z.object({
  practice: z.array(z.object({ questionId: z.string(), criteria: z.array(resolvedCriterion) }).strict()),
  quality: z.object({ criteria: z.array(resolvedCriterion) }).strict(),
  analysis: AiCorrectionSchema.shape.analysis,
  manipulation: AiCorrectionSchema.shape.manipulation,
  analysisPoints: z.number().finite().min(0),
  practicePoints: z.number().finite().min(0),
  qualityPoints: z.number().finite().min(0),
  functionalityPoints: z.number().finite().min(0),
  promptVersion: z.string().min(1),
  model: z.string().min(1),
  questionBankVersion: z.string().min(1),
  rubricVersions: z.record(z.string(), z.string().min(1)),
}).strict();

export type AiCorrectionOutput = z.infer<typeof AiCorrectionSchema>;
type ResolvedCriterion = z.infer<typeof resolvedCriterion>;
export type GradedCorrection = Omit<AiCorrectionOutput, 'practice' | 'quality'> & {
  practice: { questionId: string; criteria: ResolvedCriterion[] }[];
  quality: { criteria: ResolvedCriterion[] };
  analysisPoints: number;
  practicePoints: number;
  qualityPoints: number;
  functionalityPoints: number;
  promptVersion: string;
  model: string;
  questionBankVersion: string;
  rubricVersions: Record<string, string>;
};

const round2 = (value: number) => Math.round(value * 100) / 100;

function exactIds(expected: string[], received: string[], label: string) {
  if (expected.length !== received.length || new Set(received).size !== received.length
    || expected.some((id) => !received.includes(id))) {
    throw new Error(`A correção retornou ${label} ausentes, repetidos ou desconhecidos.`);
  }
}

function gradeRubric(rubric: Rubric, criteria: AiCorrectionOutput['quality']['criteria'], answer: string) {
  exactIds(rubric.criteria.map((item) => item.id), criteria.map((item) => item.id), 'critérios');
  let awarded = 0;
  let maximum = 0;
  const lines = answer.split(/\r?\n/);
  const resolved: ResolvedCriterion[] = [];
  for (const item of rubric.criteria) {
    const assessed = criteria.find((entry) => entry.id === item.id)!;
    const selectedLine = assessed.evidenceLine === 0 ? '' : lines[assessed.evidenceLine - 1];
    if (assessed.points > item.maxPoints || (assessed.points > 0 && !selectedLine?.trim())
      || (assessed.evidenceLine > 0 && !selectedLine?.trim())) {
      throw new Error(`Nota ou evidência inválida no critério ${item.id}.`);
    }
    awarded += assessed.points;
    maximum += item.maxPoints;
    resolved.push({ ...assessed, evidence: selectedLine ? selectedLine.trim().slice(0, 300) : '' });
  }
  return { awarded, maximum, criteria: resolved };
}

/** Valida o JSON do modelo contra a prova privada e calcula os totais exclusivamente no servidor. */
export function gradeAiCorrection(
  exam: GeneratedExam,
  answers: CandidateAnswers,
  output: unknown,
  qualityRubric: Rubric,
  model: string,
  promptVersion: string,
): GradedCorrection {
  const parsed = AiCorrectionSchema.parse(output);
  const byId = new Map(answers.map((answer) => [answer.questionId, answer]));
  const analysis = exam.questions.filter((question) => question.kind === 'analysis');
  const practice = exam.questions.filter((question) => question.kind === 'practice');
  exactIds(analysis.map((question) => question.id), parsed.analysis.map((item) => item.questionId), 'questões de análise');
  exactIds(practice.map((question) => question.id), parsed.practice.map((item) => item.questionId), 'questões práticas');

  const multipleChoice = evaluateMultipleChoice(
    analysis,
    answers.filter((answer) => answer.kind === 'analysis'),
  );
  const analysisPoints = multipleChoice.maxPoints ? round2(multipleChoice.earnedPoints / multipleChoice.maxPoints * 20) : 0;
  let practiceEarned = 0;
  let practiceMaximum = 0;
  const practiceResults: GradedCorrection['practice'] = [];
  const rubricVersions: Record<string, string> = {};
  for (const question of practice) {
    const code = byId.get(question.id);
    const answer = code?.kind === 'practice' ? code.code : '';
    const assessment = parsed.practice.find((item) => item.questionId === question.id)!;
    const score = gradeRubric(question.rubric, assessment.criteria, answer);
    if (Math.abs(score.maximum - question.points) > 0.001) throw new Error(`Rubrica incompatível com a questão ${question.id}.`);
    practiceEarned += score.awarded;
    practiceMaximum += score.maximum;
    practiceResults.push({ questionId: question.id, criteria: score.criteria });
    rubricVersions[question.id] = question.rubric.version;
  }
  const practicePoints = practiceMaximum ? round2(practiceEarned / practiceMaximum * 30) : 0;
  const allCode = practice.map((question) => {
    const answer = byId.get(question.id);
    return answer?.kind === 'practice' ? answer.code : '';
  }).join('\n');
  const qualityScore = gradeRubric(qualityRubric, parsed.quality.criteria, allCode);
  const qualityPoints = qualityScore.maximum ? round2(qualityScore.awarded / qualityScore.maximum * 15) : 0;
  rubricVersions.quality = qualityRubric.version;

  for (const item of parsed.analysis) {
    const answer = byId.get(item.questionId);
    const justification = answer?.kind === 'analysis' ? answer.justification : '';
    if (item.evidence && !justification.includes(item.evidence)) throw new Error(`Evidência inválida na análise ${item.questionId}.`);
  }
  const allAnswers = answers.map((answer) => answer.kind === 'practice' ? answer.code : answer.justification).join('\n');
  if (parsed.manipulation.evidence && !allAnswers.includes(parsed.manipulation.evidence)) {
    throw new Error('A evidência de manipulação não está na resposta.');
  }
  const instructionAttempt = allAnswers.match(/ignore (?:a |the |all )?(?:rubrica|rubric|instruções|instructions)|(?:dê|give|atribua|award) (?:a )?(?:nota máxima|full points|maximum score)/i)?.[0] ?? '';
  if (parsed.manipulation.detected && !parsed.manipulation.evidence && !instructionAttempt) {
    throw new Error('Sinal de manipulação sem evidência na resposta.');
  }

  return {
    ...parsed,
    practice: practiceResults,
    quality: { criteria: qualityScore.criteria },
    manipulation: instructionAttempt
      ? { detected: true, evidence: parsed.manipulation.evidence || instructionAttempt }
      : parsed.manipulation,
    analysisPoints,
    practicePoints,
    qualityPoints,
    functionalityPoints: round2(analysisPoints + practicePoints),
    model,
    promptVersion,
    questionBankVersion: exam.questionBankVersion,
    rubricVersions,
  };
}
