import { describe, expect, it } from 'vitest';
import {
  CandidateAnswerSchema,
  GenerateExamRequestSchema,
  QuestionBankSchema,
  QuestionParameterSchema,
  QuestionTemplateSchema,
  RubricSchema,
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
  it('aceita templates válidos para análise e prática', () => {
    const practiceTemplate = {
      id: 'pratica-1',
      profile: 'full-stack',
      kind: 'practice',
      points: 10,
      parameters: [],
      language: 'typescript',
      promptTemplate: 'Implemente a função.',
      visibleExamples: [
        { id: 'teste-1', description: 'Entrada básica.', inputTemplate: '1', expectedOutputTemplate: '1' },
        { id: 'teste-2', description: 'Entrada vazia.', inputTemplate: '[]', expectedOutputTemplate: '[]' },
      ],
      rubric: { version: 'v1', criteria: [{ id: 'correcao', description: 'Saída correta.', maxPoints: 10 }] },
    };

    expect(QuestionTemplateSchema.parse(analysisTemplate).kind).toBe('analysis');
    expect(QuestionTemplateSchema.parse(practiceTemplate).kind).toBe('practice');
  });

  it('applies the default analysis and practice counts', () => {
    const request = GenerateExamRequestSchema.parse({
      seed: 'seed-default-counts',
      profile: 'data-engineer',
      questionBankVersion: 'v1',
      templates: [analysisTemplate],
    });

    expect(request.selection).toEqual({ analysisCount: 6, practiceCount: 2 });
  });

  it('recusa identificadores repetidos em rubricas, parâmetros, alternativas, exemplos visíveis e banco', () => {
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

    expect(QuestionTemplateSchema.safeParse({
      id: 'pratica-dup',
      profile: 'full-stack',
      kind: 'practice',
      points: 10,
      parameters: [],
      language: 'typescript',
      promptTemplate: 'Implemente.',
      visibleExamples: [
        { id: 'ex-1', description: 'A', inputTemplate: '1', expectedOutputTemplate: '1' },
        { id: 'ex-1', description: 'B', inputTemplate: '2', expectedOutputTemplate: '2' },
      ],
      rubric: { version: 'v1', criteria: [{ id: 'c1', description: 'Ok', maxPoints: 10 }] },
    }).success).toBe(false);

    expect(QuestionBankSchema.safeParse([analysisTemplate, analysisTemplate]).success).toBe(false);
  });

  it('valida respostas separadas para análise e prática sem aceitar campos de nota do cliente', () => {
    expect(CandidateAnswerSchema.safeParse({
      kind: 'analysis', questionId: 'analise-1', selectedOptionId: 'a', justification: 'Porque os tipos coincidem.',
    }).success).toBe(true);
    expect(CandidateAnswerSchema.safeParse({
      kind: 'practice', questionId: 'pratica-1', code: 'print(1)',
    }).success).toBe(true);
    expect(CandidateAnswerSchema.safeParse({
      kind: 'analysis', questionId: 'analise-1', selectedOptionId: 'a', justification: 'ok', score: 100,
    }).success).toBe(false);
  });
});
