import { createSeededRandom } from './seeded-random';
import {
  GenerateExamRequestSchema,
  PublicExamSchema,
  type GenerateExamInput,
  type PublicExam,
  type PublicQuestion,
  type QuestionTemplate,
  type Rubric,
  withoutLegacyPractice,
} from './contracts';

type ParameterValues = Record<string, string | number | boolean>;

export type GeneratedAnalysisQuestion = {
  id: string;
  prompt: string;
  points: number;
  parameterValues: ParameterValues;
  rubric: Rubric;
  kind: 'analysis';
  options: { id: string; text: string }[];
  correctOptionId: string;
  wrongAnswerPenalty: number;
};

export type GeneratedQuestion = GeneratedAnalysisQuestion;

export type GeneratedExam = {
  schemaVersion: 1;
  profile: GenerateExamInput['profile'];
  questionBankVersion: string;
  questions: GeneratedQuestion[];
};

const compareIds = (left: QuestionTemplate, right: QuestionTemplate) => (left.id < right.id ? -1 : 1);

function renderTemplate(template: string, values: ParameterValues, questionId: string): string {
  const rendered = template.replace(/\{\{([a-zA-Z][a-zA-Z0-9_]*)\}\}/g, (placeholder, key: string) => {
    if (!Object.hasOwn(values, key)) {
      throw new Error(`A questão ${questionId} usa o parâmetro não definido "${key}".`);
    }
    return String(values[key]);
  });

  if (/\{\{[^}]*\}\}/.test(rendered)) {
    throw new Error(`A questão ${questionId} contém um parâmetro com formato inválido.`);
  }
  return rendered;
}

function renderRubric(rubric: Rubric, values: ParameterValues, questionId: string): Rubric {
  return {
    version: rubric.version,
    criteria: rubric.criteria.map((criterion) => ({
      ...criterion,
      description: renderTemplate(criterion.description, values, questionId),
    })),
  };
}

function generateQuestion(template: QuestionTemplate, seed: string): GeneratedQuestion {
  const random = createSeededRandom(`${seed}\u0000question\u0000${template.profile}\u0000${template.id}`);
  const parameterValues = Object.fromEntries(
    template.parameters.map((parameter) => [parameter.key, random.pick(parameter.values)]),
  );
  const prompt = renderTemplate(template.promptTemplate, parameterValues, template.id);
  const rubric = renderRubric(template.rubric, parameterValues, template.id);
  const correctOptionId = renderTemplate(template.correctOptionIdTemplate, parameterValues, template.id);
  const options = random.shuffle(template.options).map((option) => ({
    id: option.id,
    text: renderTemplate(option.textTemplate, parameterValues, template.id),
  }));

  if (!options.some((option) => option.id === correctOptionId)) {
    throw new Error(`A questão ${template.id} gerou uma alternativa correta inexistente.`);
  }

  return {
    id: template.id, prompt, points: template.points, parameterValues, rubric,
    kind: 'analysis', options, correctOptionId, wrongAnswerPenalty: template.wrongAnswerPenalty,
  };
}

/** Gera uma prova reproduzível; gabaritos e rubricas permanecem na representação privada. */
export function generateExam(request: GenerateExamInput): GeneratedExam {
  const input = GenerateExamRequestSchema.parse(request);
  const analysisBank = input.templates
    .filter((template) => template.profile === input.profile)
    .sort(compareIds);

  if (analysisBank.length < input.selection.analysisCount) {
    throw new Error(`Banco insuficiente: são necessárias ${input.selection.analysisCount} questões de análise para ${input.profile}.`);
  }

  const selectionRandom = createSeededRandom(`${input.seed}\u0000selection\u0000${input.profile}\u0000${input.questionBankVersion}`);
  const selectedAnalysis = selectionRandom.shuffle(analysisBank).slice(0, input.selection.analysisCount);

  return {
    schemaVersion: 1,
    profile: input.profile,
    questionBankVersion: input.questionBankVersion,
    questions: selectedAnalysis.map((template) => generateQuestion(template, input.seed)),
  };
}

/** Remove questões `practice` de provas antigas persistidas no Mongo; a prova atual só tem análise. */
export function withoutLegacyPracticeQuestions(exam: GeneratedExam): GeneratedExam {
  return { ...exam, questions: withoutLegacyPractice(exam.questions) as GeneratedQuestion[] };
}

/** Projeção segura para a prova pública; o contrato estrito rejeita qualquer campo privado. */
export function toPublicExam(exam: GeneratedExam): PublicExam {
  const questions: PublicQuestion[] = withoutLegacyPracticeQuestions(exam).questions.map((question) => ({
    id: question.id,
    kind: question.kind,
    prompt: question.prompt,
    points: question.points,
    options: question.options,
  }));

  return PublicExamSchema.parse({
    schemaVersion: exam.schemaVersion,
    profile: exam.profile,
    questionBankVersion: exam.questionBankVersion,
    questions,
  });
}
