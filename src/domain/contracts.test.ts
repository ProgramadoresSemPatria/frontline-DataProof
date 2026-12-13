import { describe, expect, it } from 'vitest';
import {
  CandidateAnswerSchema,
  GenerateExamRequestSchema,
  QuestionBankSchema,
  QuestionParameterSchema,
  QuestionTemplateSchema,
  RubricSchema,
  withoutLegacyPractice,
} from './contracts';

const analysisTemplate = {
  id: 'analise-1',
  profile: 'data-engineer',
  kind: 'analysis',
  points: 2,
  parameters: [{ key: 'value', values: [10, 20] }],
  promptTemplate: 'Qual é o valor {{value}}?',
  options: [
    { id: 'a', textTemplate: 'Opção A' },
    { id: 'b', textTemplate: 'Opção B' },
  ],
  correctOptionIdTemplate: 'a',
  rubric: { version: 'v1', criteria: [{ id: 'explicacao', description: 'Justifica.', maxPoints: 1 }] },
};

describe('contratos da prova', () => {
  it('aceita template de análise e recusa template prático', () => {
    expect(QuestionTemplateSchema.parse(analysisTemplate).kind).toBe('analysis');
    expect(QuestionTemplateSchema.safeParse({ ...analysisTemplate, kind: 'practice', language: 'python' }).success).toBe(false);
  });

  it('descarta itens práticos de documentos antigos sem tocar nos demais', () => {
    expect(withoutLegacyPractice([{ kind: 'practice', id: 'p' }, analysisTemplate])).toEqual([analysisTemplate]);
    expect(withoutLegacyPractice(undefined)).toBeUndefined();
  });

  it('applies the default analysis count', () => {
    const request = GenerateExamRequestSchema.parse({
      seed: 'seed-default-counts',
      profile: 'data-engineer',
      questionBankVersion: 'v1',
      templates: [analysisTemplate],
    });

    expect(request.selection).toEqual({ analysisCount: 6 });
  });

  it('recusa identificadores repetidos em rubricas, parâmetros, alternativas e banco', () => {
    expect(RubricSchema.safeParse({
      version: 'v1',
      criteria: [
        { id: 'c1', description: 'A', maxPoints: 1 },
        { id: 'c1', description: 'B', maxPoints: 1 },
      ],
    }).success).toBe(false);

    expect(QuestionParameterSchema.safeParse({ key: 'n', values: [1, 1] }).success).toBe(false);

    expect(QuestionTemplateSchema.safeParse({
      ...analysisTemplate,
      parameters: [
        { key: 'dup', values: [1, 2] },
        { key: 'dup', values: [3, 4] },
      ],
    }).success).toBe(false);

    expect(QuestionTemplateSchema.safeParse({
      ...analysisTemplate,
      options: [{ id: 'a', textTemplate: 'A' }, { id: 'a', textTemplate: 'B' }],
    }).success).toBe(false);

    expect(QuestionBankSchema.safeParse([analysisTemplate, analysisTemplate]).success).toBe(false);
  });

  it('valida respostas de análise sem aceitar campos de nota do cliente', () => {
    expect(CandidateAnswerSchema.safeParse({
      kind: 'analysis', questionId: 'analise-1', selectedOptionId: 'a', justification: 'Porque os tipos coincidem.',
    }).success).toBe(true);
    expect(CandidateAnswerSchema.safeParse({
      kind: 'practice', questionId: 'pratica-1', code: 'print(1)',
    }).success).toBe(false);
    expect(CandidateAnswerSchema.safeParse({
      kind: 'analysis', questionId: 'analise-1', selectedOptionId: 'a', justification: 'ok', score: 100,
    }).success).toBe(false);
  });
});
