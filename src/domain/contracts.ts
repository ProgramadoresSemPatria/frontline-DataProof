import { z } from 'zod';
import { TRACK_IDS } from './tracks';

const IdSchema = z.string().trim().min(1).max(120);
const ParameterValueSchema = z.union([z.string(), z.number().finite(), z.boolean()]);

export const TrackIdSchema = z.enum(TRACK_IDS);

export const RubricCriterionSchema = z.object({
  id: IdSchema,
  description: z.string().trim().min(1),
  maxPoints: z.number().finite().positive(),
}).strict();

export const RubricSchema = z.object({
  version: IdSchema,
  criteria: z.array(RubricCriterionSchema).min(1),
}).strict().superRefine((rubric, context) => {
  const seen = new Set<string>();
  rubric.criteria.forEach((criterion, index) => {
    if (seen.has(criterion.id)) {
      context.addIssue({ code: 'custom', path: ['criteria', index, 'id'], message: 'O identificador do critério de rubrica está repetido.' });
    }
    seen.add(criterion.id);
  });
});

export const QuestionParameterSchema = z.object({
  key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]*$/),
  values: z.array(ParameterValueSchema).min(2),
}).strict().superRefine((parameter, context) => {
  const values = new Set(parameter.values.map((value) => JSON.stringify(value)));
  if (values.size !== parameter.values.length) {
    context.addIssue({ code: 'custom', path: ['values'], message: 'Os valores de um parâmetro precisam ser únicos.' });
  }
});

const QuestionTemplateBase = {
  id: IdSchema,
  profile: TrackIdSchema,
  points: z.number().finite().positive(),
  parameters: z.array(QuestionParameterSchema),
  rubric: RubricSchema,
};

const AnalysisQuestionTemplateSchema = z.object({
  ...QuestionTemplateBase,
  kind: z.literal('analysis'),
  promptTemplate: z.string().trim().min(1),
  options: z.array(z.object({ id: IdSchema, textTemplate: z.string().trim().min(1) }).strict()).min(2),
  correctOptionIdTemplate: z.string().trim().min(1),
  wrongAnswerPenalty: z.number().finite().min(0).max(1).default(1 / 3),
}).strict();

const PracticeQuestionTemplateSchema = z.object({
  ...QuestionTemplateBase,
  kind: z.literal('practice'),
  language: z.enum(['python', 'sql', 'typescript']),
  promptTemplate: z.string().trim().min(1),
  visibleExamples: z.array(z.object({
    id: IdSchema,
    description: z.string().trim().min(1),
    inputTemplate: z.string(),
    expectedOutputTemplate: z.string(),
  }).strict()).min(2).max(3),
}).strict();

export const QuestionTemplateSchema = z.discriminatedUnion('kind', [
  AnalysisQuestionTemplateSchema,
  PracticeQuestionTemplateSchema,
]).superRefine((template, context) => {
  const parameterKeys = new Set<string>();
  template.parameters.forEach((parameter, index) => {
    if (parameterKeys.has(parameter.key)) {
      context.addIssue({ code: 'custom', path: ['parameters', index, 'key'], message: 'O identificador do parâmetro está repetido.' });
    }
    parameterKeys.add(parameter.key);
  });

  if (template.kind === 'analysis') {
    const optionIds = template.options.map((option) => option.id);
    if (new Set(optionIds).size !== optionIds.length) {
      context.addIssue({ code: 'custom', path: ['options'], message: 'As alternativas precisam ter identificadores únicos.' });
    }
  } else {
    const exampleIds = template.visibleExamples.map((example) => example.id);
    if (new Set(exampleIds).size !== exampleIds.length) {
      context.addIssue({ code: 'custom', path: ['visibleExamples'], message: 'Os testes visíveis precisam ter identificadores únicos.' });
    }
  }
});

export const QuestionBankSchema = z.array(QuestionTemplateSchema).min(1).superRefine((templates, context) => {
  const seen = new Set<string>();
  templates.forEach((template, index) => {
    const key = `${template.profile}:${template.id}`;
    if (seen.has(key)) {
      context.addIssue({ code: 'custom', path: [index, 'id'], message: 'O identificador da questão está repetido neste perfil.' });
    }
    seen.add(key);
  });
});

export const ExamSelectionSchema = z.object({
  analysisCount: z.number().int().min(6).max(8).default(6),
  practiceCount: z.number().int().min(2).max(3).default(2),
}).strict();

export const GenerateExamRequestSchema = z.object({
  seed: z.string().min(1),
  profile: TrackIdSchema,
  questionBankVersion: IdSchema,
  templates: QuestionBankSchema,
  selection: ExamSelectionSchema.default({ analysisCount: 6, practiceCount: 2 }),
}).strict();

export const PublicOptionSchema = z.object({ id: IdSchema, text: z.string().min(1) }).strict();

export const PublicAnalysisQuestionSchema = z.object({
  id: IdSchema,
  kind: z.literal('analysis'),
  prompt: z.string().min(1),
  points: z.number().finite().positive(),
  options: z.array(PublicOptionSchema).min(2),
}).strict();

export const PublicPracticeQuestionSchema = z.object({
  id: IdSchema,
  kind: z.literal('practice'),
  prompt: z.string().min(1),
  points: z.number().finite().positive(),
  language: z.enum(['python', 'sql', 'typescript']),
  visibleExamples: z.array(z.object({
    id: IdSchema,
    description: z.string().min(1),
    input: z.string(),
    expectedOutput: z.string(),
  }).strict()).min(2).max(3),
}).strict();

export const PublicQuestionSchema = z.discriminatedUnion('kind', [
  PublicAnalysisQuestionSchema,
  PublicPracticeQuestionSchema,
]);

export const PublicExamSchema = z.object({
  schemaVersion: z.literal(1),
  profile: TrackIdSchema,
  questionBankVersion: IdSchema,
  questions: z.array(PublicQuestionSchema).min(1),
}).strict();

export const CandidateAnswerSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('analysis'),
    questionId: IdSchema,
    selectedOptionId: IdSchema.nullable(),
    justification: z.string().max(500),
  }).strict(),
  z.object({
    kind: z.literal('practice'),
    questionId: IdSchema,
    code: z.string().max(100_000),
  }).strict(),
]);

export const CandidateAnswersSchema = z.array(CandidateAnswerSchema).max(32).superRefine((answers, context) => {
  const seen = new Set<string>();
  answers.forEach((answer, index) => {
    if (seen.has(answer.questionId)) {
      context.addIssue({ code: 'custom', path: [index, 'questionId'], message: 'A resposta para esta questão está duplicada.' });
    }
    seen.add(answer.questionId);
  });
});

export type TrackId = z.infer<typeof TrackIdSchema>;
export type RubricCriterion = z.infer<typeof RubricCriterionSchema>;
export type Rubric = z.infer<typeof RubricSchema>;
export type QuestionParameter = z.infer<typeof QuestionParameterSchema>;
export type QuestionTemplate = z.infer<typeof QuestionTemplateSchema>;
export type AnalysisQuestionTemplate = Extract<QuestionTemplate, { kind: 'analysis' }>;
export type PracticeQuestionTemplate = Extract<QuestionTemplate, { kind: 'practice' }>;
export type ExamSelection = z.infer<typeof ExamSelectionSchema>;
export type GenerateExamInput = z.input<typeof GenerateExamRequestSchema>;
export type GenerateExamRequest = z.output<typeof GenerateExamRequestSchema>;
export type PublicOption = z.infer<typeof PublicOptionSchema>;
export type PublicAnalysisQuestion = z.infer<typeof PublicAnalysisQuestionSchema>;
export type PublicPracticeQuestion = z.infer<typeof PublicPracticeQuestionSchema>;
export type PublicQuestion = z.infer<typeof PublicQuestionSchema>;
export type PublicExam = z.infer<typeof PublicExamSchema>;
export type CandidateAnswer = z.infer<typeof CandidateAnswerSchema>;
export type CandidateAnswers = z.infer<typeof CandidateAnswersSchema>;
