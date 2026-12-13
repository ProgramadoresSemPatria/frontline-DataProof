import { describe, expect, it } from 'vitest';
import { DataEngineerQuestionBankSchema } from './question-bank-contract';

const rubric = {
  version: 'rubrica-teste-v1',
  criteria: [{ id: 'criterio', description: 'Aplica a regra corretamente.', maxPoints: 1 }],
};

const analysis = (id: string) => ({
  id,
  profile: 'data-engineer',
  kind: 'analysis',
  points: 1,
  parameters: [],
  promptTemplate: 'Qual regra deve ser aplicada?',
  options: [{ id: 'a', textTemplate: 'Regra A' }, { id: 'b', textTemplate: 'Regra B' }],
  correctOptionIdTemplate: 'a',
  rubric,
});

const practice = (id: string) => ({
  id,
  profile: 'data-engineer',
  kind: 'practice',
  points: 2,
  parameters: [],
  language: 'python',
  promptTemplate: 'Implemente a transformação solicitada.',
  visibleExamples: [
    { id: 'exemplo-1', description: 'Entrada válida.', inputTemplate: '1', expectedOutputTemplate: '1' },
    { id: 'exemplo-2', description: 'Entrada vazia.', inputTemplate: '', expectedOutputTemplate: '' },
  ],
  rubric,
});

const validBank = {
  version: 'data-engineer-v1',
  templates: [
    ...Array.from({ length: 8 }, (_, index) => analysis(`analise-${index + 1}`)),
    ...Array.from({ length: 3 }, (_, index) => practice(`pratica-${index + 1}`)),
  ],
};

describe('contrato do banco privado Data Engineer', () => {
  it('aceita 8 questões de análise e 3 práticas com exemplos e rubricas', () => {
    const bank = DataEngineerQuestionBankSchema.parse(validBank);

    expect(bank.templates.filter((template) => template.kind === 'analysis')).toHaveLength(8);
    expect(bank.templates.filter((template) => template.kind === 'practice')).toHaveLength(3);
    expect(bank.templates.filter((template) => template.kind === 'analysis')
      .every((template) => template.wrongAnswerPenalty === 1 / 3)).toBe(true);
  });

  it('exige volume suficiente para a seleção padrão da prova', () => {
    const tooFewPractice = { ...validBank, templates: validBank.templates.slice(0, 10) };
    const tooFewAnalysis = { ...validBank, templates: validBank.templates.slice(1) };

    expect(DataEngineerQuestionBankSchema.safeParse(tooFewPractice).success).toBe(false);
    expect(DataEngineerQuestionBankSchema.safeParse(tooFewAnalysis).success).toBe(false);
  });

  it('recusa templates pertencentes a outro perfil', () => {
    const otherProfile = { ...analysis('analise-extra'), profile: 'full-stack' };

    expect(DataEngineerQuestionBankSchema.safeParse({
      ...validBank,
      templates: [...validBank.templates, otherProfile],
    }).success).toBe(false);
  });
});
