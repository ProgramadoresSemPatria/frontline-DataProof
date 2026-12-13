import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import type { GradedCorrection } from '@/domain/ai-correction';

vi.mock('server-only', () => ({}));

const mocked = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  db: vi.fn(),
  countDocuments: vi.fn(),
  attemptsToArray: vi.fn(),
  correctionsToArray: vi.fn(),
  usersToArray: vi.fn(),
}));

vi.mock('./session', () => ({ requireAdmin: mocked.requireAdmin }));
vi.mock('./db', () => ({
  db: mocked.db,
  col: {
    attempts: () => ({
      countDocuments: mocked.countDocuments,
      find: () => ({ sort: () => ({ limit: () => ({ toArray: mocked.attemptsToArray }) }) }),
    }),
    aiCorrections: () => ({ find: () => ({ toArray: mocked.correctionsToArray }) }),
    users: () => ({ find: () => ({ toArray: mocked.usersToArray }) }),
  },
}));

import { getAdminInsights } from './admin-insights';

describe('indicadores administrativos no servidor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.requireAdmin.mockResolvedValue({ userId: new ObjectId(), role: 'admin', name: 'Admin' });
    mocked.db.mockResolvedValue({});
  });

  it('retorna resumo vazio quando não há tentativas no período', async () => {
    mocked.countDocuments.mockResolvedValueOnce(0);
    mocked.attemptsToArray.mockResolvedValueOnce([]);

    const insights = await getAdminInsights();
    expect(insights.totalAttempts).toBe(0);
    expect(insights.sampledAttempts).toBe(0);
    expect(insights.candidates).toEqual([]);
    expect(mocked.correctionsToArray).not.toHaveBeenCalled();
    expect(mocked.usersToArray).not.toHaveBeenCalled();
  });

  it('agrega correções e preenche nome/e-mail ou fallback para candidato removido', async () => {
    const u1 = new ObjectId();
    const u2 = new ObjectId();
    const a1 = new ObjectId();
    const a2 = new ObjectId();
    const privateExam = {
      schemaVersion: 1 as const,
      profile: 'data-engineer' as const,
      questionBankVersion: 'b1',
      questions: [{
        id: 'q1', kind: 'analysis' as const, prompt: 'Q1', points: 2,
        options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }],
        correctOptionId: 'a', wrongAnswerPenalty: 1 / 3, parameterValues: {},
        rubric: { version: 'r1', criteria: [{ id: 'c1', description: 'C1', maxPoints: 2 }] },
      }],
    };
    const grade: GradedCorrection = {
      questionBankVersion: 'b1', rubricVersions: {}, analysis: [], practice: [],
      quality: { criteria: [] }, manipulation: { detected: false, evidence: '' },
      analysisPoints: 20, practicePoints: 0, qualityPoints: 0, functionalityPoints: 20,
      model: 'm', promptVersion: 'p',
    };

    mocked.countDocuments.mockResolvedValueOnce(2);
    mocked.attemptsToArray.mockResolvedValueOnce([
      { _id: a1, userId: u1, trackId: 'data-engineer', privateExam, candidateAnswers: [{ kind: 'analysis', questionId: 'q1', selectedOptionId: 'a', justification: '' }] },
      { _id: a2, userId: u2, trackId: 'data-engineer', privateExam, candidateAnswers: [{ kind: 'analysis', questionId: 'q1', selectedOptionId: 'b', justification: '' }] },
    ]);
    mocked.correctionsToArray.mockResolvedValueOnce([
      { _id: a1, grade },
      { _id: a2, grade },
    ]);
    mocked.usersToArray.mockResolvedValueOnce([{ _id: u1, name: 'Ana', email: 'ana@example.test' }]);

    const insights = await getAdminInsights();
    expect(insights.correctedAttempts).toBe(2);
    expect(insights.displayedCandidates).toBe(2);
    expect(insights.candidates).toEqual(expect.arrayContaining([
      expect.objectContaining({ userId: u1.toHexString(), name: 'Ana', email: 'ana@example.test' }),
      expect.objectContaining({ userId: u2.toHexString(), name: 'Candidato removido', email: '' }),
    ]));
  });
});
