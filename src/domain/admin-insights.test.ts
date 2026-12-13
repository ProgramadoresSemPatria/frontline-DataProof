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
      { id: 'p', kind: 'practice', prompt: 'Prática', points: 10, language: 'python', parameterValues: {},
        visibleExamples: [], rubric: { version: 'practice-v1', criteria: [
          { id: 'resultado', description: 'Resultado correto', maxPoints: 10 },
        ] } },
    ],
  },
  candidateAnswers: [
    { kind: 'analysis', questionId: 'a', selectedOptionId: 'y', justification: '' },
    { kind: 'practice', questionId: 'p', code: 'def solve(): pass' },
  ],
};
const grade = {
  questionBankVersion: 'bank-v1', rubricVersions: { p: 'practice-v1' },
  analysis: [], manipulation: { detected: false, evidence: '' },
  quality: { criteria: [] }, analysisPoints: 0, practicePoints: 6, qualityPoints: 0,
  functionalityPoints: 6, model: 'test', promptVersion: 'test',
  practice: [{ questionId: 'p', criteria: [{ id: 'resultado', points: 2,
    justification: 'Parcial', evidenceLine: 1, evidence: 'def solve(): pass' }] }],
} satisfies GradedCorrection;

describe('indicadores administrativos', () => {
  it('conta escolhas únicas e erros sem expor respostas', () => {
    const result = summarizeAdminInsights([attempt, { ...attempt, id: 'attempt-2' }],
      [{ attemptId: attempt.id, grade }]);
    expect(result.popularity[0]).toEqual({ trackId: 'data-engineer', attempts: 2, candidates: 1 });
    expect(result.correctedAttempts).toBe(1);
    expect(result.candidates[0]).toMatchObject({ successes: 0, errors: 2, assessed: 2,
      majorError: 'Análise: a', majorSuccess: '—' });
    expect(result.weakest[0]).toMatchObject({ averagePercent: 20, attempts: 1 });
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
    expect(result.candidates[0]).toMatchObject({ successes: 0, errors: 4, assessed: 4 });
  });

  it('ignora uma correção de outra versão do banco', () => {
    const result = summarizeAdminInsights([attempt], [{ attemptId: attempt.id,
      grade: { ...grade, questionBankVersion: 'bank-v2' } }]);
    expect(result.correctedAttempts).toBe(0);
    expect(result.candidates).toEqual([]);
  });
});
