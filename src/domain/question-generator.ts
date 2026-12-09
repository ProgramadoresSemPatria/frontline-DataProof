import { createSeededRandom } from './seeded-random';
import {
  GenerateExamRequestSchema,
  PublicExamSchema,
  type GenerateExamInput,
  type PublicExam,
  type PublicQuestion,
  type QuestionTemplate,
  type Rubric,
} from './contracts';

type ParameterValues = Record<string, string | number | boolean>;

type GeneratedQuestionBase = {
  id: string;
  prompt: string;
  points: number;
  parameterValues: ParameterValues;
  rubric: Rubric;
};

export type GeneratedAnalysisQuestion = GeneratedQuestionBase & {
  kind: 'analysis';
  options: { id: string; text: string }[];
  correctOptionId: string;
  wrongAnswerPenalty: number;
};

export type GeneratedPracticeQuestion = GeneratedQuestionBase & {
  kind: 'practice';
  language: 'python' | 'sql' | 'typescript';
  visibleExamples: { id: string; description: string; input: string; expectedOutput: string }[];
};

export type GeneratedQuestion = GeneratedAnalysisQuestion | GeneratedPracticeQuestion;

export type GeneratedExam = {
  schemaVersion: 1;
  profile: GenerateExamInput['profile'];
  questionBankVersion: string;
  questions: GeneratedQuestion[];
};

const compareIds = (left: QuestionTemplate, right: QuestionTemplate) =>
  left.id < right.id ? -1 : left.id > right.id ? 1 : 0;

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
  const base = { id: template.id, prompt, points: template.points, parameterValues, rubric };

  if (template.kind === 'analysis') {
    const correctOptionId = renderTemplate(template.correctOptionIdTemplate, parameterValues, template.id);
    const options = random.shuffle(template.options).map((option) => ({
      id: option.id,
      text: renderTemplate(option.textTemplate, parameterValues, template.id),
    }));

    if (!options.some((option) => option.id === correctOptionId)) {
      throw new Error(`A questão ${template.id} gerou uma alternativa correta inexistente.`);
    }

    return { ...base, kind: 'analysis', options, correctOptionId, wrongAnswerPenalty: template.wrongAnswerPenalty };
  }

  return {
    ...base,
    kind: 'practice',
    language: template.language,
    visibleExamples: template.visibleExamples.map((example) => ({
      id: example.id,
      description: renderTemplate(example.description, parameterValues, template.id),
      input: renderTemplate(example.inputTemplate, parameterValues, template.id),
      expectedOutput: renderTemplate(example.expectedOutputTemplate, parameterValues, template.id),
    })),
  };
}

/** Gera uma prova reproduzível; gabaritos e rubricas permanecem na representação privada. */
export function generateExam(request: GenerateExamInput): GeneratedExam {
  const input = GenerateExamRequestSchema.parse(request);
  const analysisBank = input.templates
    .filter((template) => template.profile === input.profile && template.kind === 'analysis')
    .sort(compareIds);
  const practiceBank = input.templates
    .filter((template) => template.profile === input.profile && template.kind === 'practice')
    .sort(compareIds);

  if (analysisBank.length < input.selection.analysisCount) {
    throw new Error(`Banco insuficiente: são necessárias ${input.selection.analysisCount} questões de análise para ${input.profile}.`);
  }
  if (practiceBank.length < input.selection.practiceCount) {
    throw new Error(`Banco insuficiente: são necessárias ${input.selection.practiceCount} questões práticas para ${input.profile}.`);
  }

  const selectionRandom = createSeededRandom(`${input.seed}\u0000selection\u0000${input.profile}\u0000${input.questionBankVersion}`);
  const selectedAnalysis = selectionRandom.shuffle(analysisBank).slice(0, input.selection.analysisCount);
  const selectedPractice = selectionRandom.shuffle(practiceBank).slice(0, input.selection.practiceCount);

  return {
    schemaVersion: 1,
    profile: input.profile,
    questionBankVersion: input.questionBankVersion,
    questions: [...selectedAnalysis, ...selectedPractice].map((template) => generateQuestion(template, input.seed)),
  };
}

/** Projeção segura para a prova pública; o contrato estrito rejeita qualquer campo privado. */
export function toPublicExam(exam: GeneratedExam): PublicExam {
  const questions: PublicQuestion[] = exam.questions.map((question) => {
    if (question.kind === 'analysis') {
      return {
        id: question.id,
        kind: question.kind,
        prompt: question.prompt,
        points: question.points,
        wrongAnswerPenalty: question.wrongAnswerPenalty,
        options: question.options,
      };
    }

    return {
      id: question.id,
      kind: question.kind,
      prompt: question.prompt,
      points: question.points,
      language: question.language,
      visibleExamples: question.visibleExamples,
    };
  });

  return PublicExamSchema.parse({
    schemaVersion: exam.schemaVersion,
    profile: exam.profile,
    questionBankVersion: exam.questionBankVersion,
    questions,
  });
}
