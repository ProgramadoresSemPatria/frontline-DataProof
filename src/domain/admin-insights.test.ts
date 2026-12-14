import { describe, expect, it } from 'vitest';
import { summarizeAdminInsights, type InsightAttempt } from './admin-insights';
import type { GradedCorrection } from './ai-correction';

const attempt: InsightAttempt = {
  id: 'attempt-1', userId: 'user-1', trackId: 'data-engineer',
  privateExam: {
    schemaVersion: 1, profile: 'data-engineer', questionBankVersion: 'bank-v1',
    questions: [
      { id: 'a', kind: 'analysis', prompt: 'Análise', points: 2, options: [
        { id: 'x', text: 'X' }, { id: 'y', text: 'Y' },
      ], correctOptionId: 'x', wrongAnswerPenalty: 1 / 3, parameterValues: {},
      rubric: { version: 'analysis-v1', criteria: [{ id: 'c', description: 'C', maxPoints: 2 }] } },
    ],
  },
  candidateAnswers: [
    { kind: 'analysis', questionId: 'a', selectedOptionId: 'y', justification: '' },
  ],
};
const grade = {
  questionBankVersion: 'bank-v1', rubricVersions: { a: 'analysis-v1' },
  analysis: [], manipulation: { detected: false, evidence: '' },
  functionalityPoints: 33.33, model: 'test', promptVersion: 'test',
} satisfies GradedCorrection;

/** Tentativa gravada antes da remoção do código: questão e resposta `practice` devem ser ignoradas. */
const legacyAttempt = {
  ...attempt, id: 'attempt-legacy',
  privateExam: { ...attempt.privateExam!, questions: [...attempt.privateExam!.questions,
    { id: 'p', kind: 'practice', prompt: 'Prática', points: 10, language: 'python', parameterValues: {}, visibleExamples: [],
      rubric: { version: 'practice-v1', criteria: [{ id: 'resultado', description: 'Resultado', maxPoints: 10 }] } }] },
  candidateAnswers: [...attempt.candidateAnswers!, { kind: 'practice', questionId: 'p', code: 'def solve(): pass' }],
} as unknown as InsightAttempt;

describe('indicadores administrativos', () => {
  it('conta escolhas únicas e erros sem expor respostas', () => {
    const result = summarizeAdminInsights([attempt, { ...attempt, id: 'attempt-2' }],
      [{ attemptId: attempt.id, grade }]);
    expect(result.popularity[0]).toEqual({ trackId: 'data-engineer', attempts: 2, candidates: 1 });
    expect(result.correctedAttempts).toBe(1);
    expect(result.candidates[0]).toMatchObject({ successes: 0, errors: 1, assessed: 1,
      majorError: 'Análise: a', majorSuccess: '—' });
    expect(result.weakest[0]).toMatchObject({ averagePercent: 0, attempts: 1 });
    expect(result.strongest).toEqual([]);
    expect(JSON.stringify(result)).not.toContain('def solve');
  });

  it('agrupa tentativas do mesmo candidato e trilha em uma linha', () => {
    const secondAttempt = { ...attempt, id: 'attempt-2' };
    const result = summarizeAdminInsights([attempt, secondAttempt], [
      { attemptId: attempt.id, grade },
      { attemptId: secondAttempt.id, grade },
    ]);
    expect(result.popularity[0]).toMatchObject({ attempts: 2, candidates: 1 });
    expect(result.totalCandidates).toBe(1);
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]).toMatchObject({ successes: 0, errors: 2, assessed: 2 });
  });

  it('ignora questões práticas de tentativas antigas sem quebrar', () => {
    const result = summarizeAdminInsights([legacyAttempt], [{ attemptId: legacyAttempt.id, grade }]);
    expect(result.candidates[0]).toMatchObject({ errors: 1, assessed: 1 });
    expect(JSON.stringify(result)).not.toContain('def solve');
  });

  it('ignora uma correção de outra versão do banco', () => {
    const result = summarizeAdminInsights([attempt], [{ attemptId: attempt.id,
      grade: { ...grade, questionBankVersion: 'bank-v2' } }]);
    expect(result.correctedAttempts).toBe(0);
    expect(result.candidates).toEqual([]);
  });

  it('ordena questões fortes, fracas e candidatos por erros, ignorando questões em branco', () => {
    const question = (id: string) => ({
      id, kind: 'analysis' as const, prompt: id, points: 2,
      options: [{ id: 'x', text: 'X' }, { id: 'y', text: 'Y' }],
      correctOptionId: 'x', wrongAnswerPenalty: 1 / 3, parameterValues: {},
      rubric: { version: 'r1', criteria: [{ id: 'c', description: 'C', maxPoints: 2 }] },
    });
    const exam: NonNullable<InsightAttempt['privateExam']> = {
      schemaVersion: 1, profile: 'data-engineer', questionBankVersion: 'bank-v1',
      questions: [question('a-forte'), question('a-fraca'), question('a-branco')],
    };
    const answer = (questionId: string, selectedOptionId: string | null) => ({ kind: 'analysis' as const, questionId, selectedOptionId, justification: '' });
    const top: InsightAttempt = { id: 'att-top', userId: 'u-top', trackId: 'data-engineer', privateExam: exam,
      candidateAnswers: [answer('a-forte', 'x'), answer('a-fraca', 'x'), answer('a-branco', null)] };
    const low: InsightAttempt = { id: 'att-low', userId: 'u-low', trackId: 'data-engineer', privateExam: exam,
      candidateAnswers: [answer('a-forte', 'x'), answer('a-fraca', 'y')] };
    const third: InsightAttempt = { ...low, id: 'att-third', userId: 'u-third' };

    const result = summarizeAdminInsights([top, low, third], [top, low, third].map((item) => ({ attemptId: item.id, grade })));

    expect(result.correctedAttempts).toBe(3);
    expect(result.strongest.map((item) => item.label)).toEqual(['Análise: a-forte']);
    expect(result.weakest.map((item) => item.label)).toEqual(['Análise: a-fraca']);
    expect(result.weakest[0].averagePercent).toBe(33);
    expect(result.candidates[0]).toMatchObject({ errors: 1, majorError: 'Análise: a-fraca' });
    expect(result.candidates.find((item) => item.userId === 'u-top')).toMatchObject({ assessed: 2, successes: 2, majorSuccess: 'Análise: a-forte' });
  });
});
