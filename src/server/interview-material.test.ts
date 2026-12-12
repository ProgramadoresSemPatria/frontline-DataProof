import { expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import { CONSENT_VERSION } from '@/domain/integrity';
import { getInterviewQuestions, MissingDefenseMaterialError } from './interview';

vi.mock('server-only', () => ({}));
const reads = vi.hoisted(() => ({
  getOwnDefenseAttempt: vi.fn(),
  getFrontBAttemptContext: vi.fn(),
  submission: vi.fn(),
  saveSubmission: vi.fn(),
}));
vi.mock('./defense-attempt', () => ({ getOwnDefenseAttempt: reads.getOwnDefenseAttempt }));
vi.mock('./front-b-attempt-context', () => ({ getFrontBAttemptContext: reads.getFrontBAttemptContext }));
vi.mock('./learning', () => ({ PolicyError: class PolicyError extends Error {} }));
vi.mock('./db', () => ({
  db: async () => ({}),
  col: {
    attempts: () => ({ updateOne: async () => ({ matchedCount: 1 }) }),
    submissions: () => ({
      find: reads.submission,
      updateOne: reads.saveSubmission,
    }),
  },
}));

it('interrompe a geração antes de chamar o provedor quando há só alternativas e nenhum CSV anterior', async () => {
  const userId = new ObjectId();
  const attemptId = new ObjectId();
  const answers = [{ questionId: 'q1', kind: 'analysis', selectedOptionId: 'opcao-longa', justification: '' }];
  reads.getOwnDefenseAttempt.mockResolvedValue({ _id: attemptId, userId, consent: { version: CONSENT_VERSION }, privateExam: {}, candidateAnswers: answers });
  reads.getFrontBAttemptContext.mockResolvedValue({ answers, interviewSource: { excerpts: [{ file: 'q1.txt', text: 'opcao-longa' }], criteria: [] } });
  reads.submission.mockReturnValue({ sort: () => ({ limit: () => ({ next: async () => null }) }) });
  const provider = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Chamada inesperada ao provedor.'));
  try {
    await expect(getInterviewQuestions({ userId, role: 'student', name: 'Teste' }, String(attemptId))).rejects.toThrow(MissingDefenseMaterialError);
    expect(reads.submission).toHaveBeenCalledWith({ attemptId, userId });
    expect(provider).not.toHaveBeenCalled();
    expect(reads.saveSubmission).not.toHaveBeenCalled();
  } finally { provider.mockRestore(); }
});
