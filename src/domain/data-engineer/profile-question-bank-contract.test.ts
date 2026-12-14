import { describe, expect, it } from 'vitest';
import { assertProductionProfileBankVersion, ProfileQuestionBankSchema } from './question-bank-contract';
import { generateExam, toPublicExam } from '../question-generator';

const rubric = { version: 'privada-v1', criteria: [{ id: 'quality', description: 'Critério sintético.', maxPoints: 15 }] };
const analysis = (profile: 'full-stack' | 'ai-engineer', id: string) => ({
  id, profile, kind: 'analysis', points: 2, parameters: [{ key: 'limit', values: [2, 5] }],
  promptTemplate: 'Qual limite usar para {{limit}}?', options: [{ id: 'a', textTemplate: 'Menor' }, { id: 'b', textTemplate: 'Maior' }],
  correctOptionIdTemplate: 'a', rubric,
});
function bank(profile: 'full-stack' | 'ai-engineer') {
  return {
    profile, version: `${profile}-v1`,
    templates: Array.from({ length: 8 }, (_, i) => analysis(profile, `analysis-${i + 1}`)),
  };
}

describe('bancos privados de perfis A8', () => {
  it('bloqueia rascunhos de demonstração no caminho de carga de produção', () => {
    expect(() => assertProductionProfileBankVersion('full-stack-demo-draft-v1')).toThrow(/Rascunhos não podem ser carregados/);
    expect(() => assertProductionProfileBankVersion('full-stack-v1')).not.toThrow();
  });

  it.each(['full-stack', 'ai-engineer'] as const)('valida banco variante de %s', profile => {
    const privateBank = ProfileQuestionBankSchema.parse(bank(profile));
    expect(privateBank.templates).toHaveLength(8);
    const request = { seed: 'candidate-seed', profile, questionBankVersion: privateBank.version, templates: privateBank.templates, selection: { analysisCount: 6 } };
    const exam = generateExam(request);
    expect(generateExam(request)).toEqual(exam);
    expect(exam.questions).toHaveLength(6);
    expect(exam.questions.every(question => question.kind === 'analysis')).toBe(true);
    const publicExam = JSON.stringify(toPublicExam(exam));
    expect(publicExam).not.toContain('correctOptionId');
    expect(publicExam).not.toContain('rubric');
  });

  it('recusa banco incompleto, perfil misturado ou questão prática', () => {
    const valid = bank('full-stack');
    expect(ProfileQuestionBankSchema.safeParse({ ...valid, templates: valid.templates.slice(0, 7) }).success).toBe(false);
    expect(ProfileQuestionBankSchema.safeParse({ ...valid, templates: [...valid.templates, analysis('ai-engineer', 'other')] }).success).toBe(false);
    expect(ProfileQuestionBankSchema.safeParse({ ...valid, templates: [...valid.templates, { ...analysis('full-stack', 'p1'), kind: 'practice' }] }).success).toBe(false);
  });
});
