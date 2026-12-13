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

  it('calcula acertos fortes, ordenação de critérios/candidatos e ignora itens inconsistentes', () => {
    const examWithTwoPractice: NonNullable<InsightAttempt['privateExam']> = {
      schemaVersion: 1,
      profile: 'data-engineer',
      questionBankVersion: 'bank-v1',
      questions: [
        {
          id: 'a-ok', kind: 'analysis', prompt: 'A1', points: 2,
          options: [{ id: 'x', text: 'X' }, { id: 'y', text: 'Y' }],
          correctOptionId: 'x', wrongAnswerPenalty: 1 / 3, parameterValues: {},
          rubric: { version: 'r1', criteria: [{ id: 'c', description: 'C', maxPoints: 2 }] },
        },
        {
          id: 'a-skip', kind: 'analysis', prompt: 'A2', points: 2,
          options: [{ id: 'x', text: 'X' }, { id: 'y', text: 'Y' }],
          correctOptionId: 'x', wrongAnswerPenalty: 1 / 3, parameterValues: {},
          rubric: { version: 'r1', criteria: [{ id: 'c', description: 'C', maxPoints: 2 }] },
        },
        {
          id: 'p1', kind: 'practice', prompt: 'P1', points: 10, language: 'python',
          parameterValues: {}, visibleExamples: [],
          rubric: {
            version: 'practice-v1',
            criteria: [
              { id: 'c1', description: 'Critério 1', maxPoints: 5 },
              { id: 'c2', description: 'Critério 2', maxPoints: 5 },
              { id: 'c-invalido', description: 'Inválido', maxPoints: 5 },
            ],
          },
        },
        {
          id: 'p2', kind: 'practice', prompt: 'P2', points: 10, language: 'python',
          parameterValues: {}, visibleExamples: [],
          rubric: {
            version: 'practice-v2',
            criteria: [{ id: 'c3', description: 'Critério 3', maxPoints: 10 }],
          },
        },
      ],
    };

    const a1: InsightAttempt = {
      id: 'att-a1', userId: 'u-top', trackId: 'data-engineer',
      privateExam: examWithTwoPractice,
      candidateAnswers: [
        { kind: 'analysis', questionId: 'a-ok', selectedOptionId: 'x', justification: '' },
        { kind: 'analysis', questionId: 'a-skip', selectedOptionId: null, justification: '' },
        { kind: 'practice', questionId: 'p1', code: 'x = 1' },
        { kind: 'practice', questionId: 'p2', code: 'y = 2' },
      ],
    };
    const a2: InsightAttempt = {
      id: 'att-a2', userId: 'u-low', trackId: 'data-engineer',
      privateExam: examWithTwoPractice,
      candidateAnswers: [
        { kind: 'analysis', questionId: 'a-ok', selectedOptionId: 'y', justification: '' },
        { kind: 'practice', questionId: 'p1', code: 'x = 1' },
        { kind: 'practice', questionId: 'p2', code: 'y = 2' },
      ],
    };

    const g1: GradedCorrection = {
      ...grade,
      rubricVersions: { p1: 'practice-v1', p2: 'versao-antiga' },
      practice: [
        {
          questionId: 'p1',
          criteria: [
            { id: 'c1', points: 5, justification: 'Ótimo', evidenceLine: 1, evidence: 'x = 1' },
            { id: 'c2', points: 4, justification: 'Bom', evidenceLine: 1, evidence: 'x = 1' },
            { id: 'c-invalido', points: 99, justification: 'Fora', evidenceLine: 1, evidence: 'x = 1' },
          ],
        },
        { questionId: 'p2', criteria: [{ id: 'c3', points: 10, justification: 'Ok', evidenceLine: 1, evidence: 'y = 2' }] },
      ],
    };
    const g2: GradedCorrection = {
      ...grade,
      rubricVersions: { p1: 'practice-v1', p2: 'practice-v2' },
      practice: [
        {
          questionId: 'p1',
          criteria: [
            { id: 'c1', points: 4, justification: 'Bom', evidenceLine: 1, evidence: 'x = 1' },
            { id: 'c2', points: 1, justification: 'Fraco', evidenceLine: 1, evidence: 'x = 1' },
          ],
        },
        { questionId: 'p2', criteria: [{ id: 'c3', points: 2, justification: 'Fraco', evidenceLine: 1, evidence: 'y = 2' }] },
      ],
    };

    const result = summarizeAdminInsights([a1, a2], [
      { attemptId: a1.id, grade: g1 },
      { attemptId: a2.id, grade: g2 },
    ]);

    expect(result.correctedAttempts).toBe(2);
    expect(result.strongest.map((c) => c.label)).toEqual(['Critério 1']);
    expect(result.weakest.map((c) => c.label)).toEqual(['Critério 3']);
    expect(result.candidates.map((c) => c.userId)).toEqual(['u-low', 'u-top']);
    expect(result.candidates[1].majorSuccess).toBe('Análise: a-ok');
  });

  it('ordena múltiplos critérios fortes e fracos corretamente', () => {
    const exam: NonNullable<InsightAttempt['privateExam']> = {
      schemaVersion: 1,
      profile: 'data-engineer',
      questionBankVersion: 'bank-v1',
      questions: [
        {
          id: 'p1', kind: 'practice', prompt: 'P1', points: 20, language: 'python',
          parameterValues: {}, visibleExamples: [],
          rubric: {
            version: 'v1',
            criteria: [
              { id: 's1', description: 'Forte 80', maxPoints: 10 },
              { id: 's2', description: 'Forte 100', maxPoints: 10 },
              { id: 'w1', description: 'Fraco 40', maxPoints: 10 },
              { id: 'w2', description: 'Fraco 10', maxPoints: 10 },
            ],
          },
        },
      ],
    };
    const att: InsightAttempt = {
      id: 'att-sort', userId: 'u1', trackId: 'data-engineer',
      privateExam: exam,
      candidateAnswers: [{ kind: 'practice', questionId: 'p1', code: 'a = 1' }],
    };
    const g: GradedCorrection = {
      ...grade,
      rubricVersions: { p1: 'v1' },
      practice: [{
        questionId: 'p1',
        criteria: [
          { id: 's1', points: 8, justification: 'Bom', evidenceLine: 1, evidence: 'a = 1' },
          { id: 's2', points: 10, justification: 'Ótimo', evidenceLine: 1, evidence: 'a = 1' },
          { id: 'w1', points: 4, justification: 'Baixo', evidenceLine: 1, evidence: 'a = 1' },
          { id: 'w2', points: 1, justification: 'Muito baixo', evidenceLine: 1, evidence: 'a = 1' },
        ],
      }],
    };
    const result = summarizeAdminInsights([att], [{ attemptId: att.id, grade: g }]);
    expect(result.strongest.map((c) => c.label)).toEqual(['Forte 100', 'Forte 80']);
    expect(result.weakest.map((c) => c.label)).toEqual(['Fraco 10', 'Fraco 40']);
  });
});
