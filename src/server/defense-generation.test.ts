import { describe, expect, it, vi } from 'vitest';
import { ObjectId, type Collection } from 'mongodb';
import type { SubmissionDoc } from './db';

vi.mock('server-only', () => ({}));
vi.mock('./learning', () => ({ PolicyError: class PolicyError extends Error {} }));

import { generateDefenseStage } from './defense-generation';

const submission = {
  _id: new ObjectId(),
  attemptId: new ObjectId(),
  userId: new ObjectId(),
} as SubmissionDoc;

describe('controle de lease da geração de etapas da defesa', () => {
  it('adquire lease, salva resultado e retorna valor lido', async () => {
    const col = {
      updateOne: vi.fn().mockResolvedValue({ matchedCount: 1 }),
      findOneAndUpdate: vi.fn().mockResolvedValue({ ...submission, interviewPromptVersion: 'v1', interviewQuestions: { questions: [] } }),
      findOne: vi.fn(),
    } as unknown as Collection<SubmissionDoc>;

    const result = await generateDefenseStage(
      col, submission, 'interviewQuestions', { interviewQuestions: { $exists: false } },
      (doc) => doc.interviewQuestions,
      async () => ({ interviewQuestions: { questions: [] } as never }),
    );
    expect(result).toEqual({ questions: [] });
  });

  it('libera lease e propaga erro quando generate falha', async () => {
    const updateOne = vi.fn().mockResolvedValue({ matchedCount: 1 });
    const col = { updateOne, findOneAndUpdate: vi.fn(), findOne: vi.fn() } as unknown as Collection<SubmissionDoc>;

    await expect(generateDefenseStage(
      col, submission, 'interviewQuestions', {},
      (doc) => doc.interviewQuestions,
      async () => { throw new Error('falha modelo'); },
    )).rejects.toThrow('falha modelo');
    expect(updateOne).toHaveBeenCalledTimes(2);
  });

  it('reaproveita resultado já salvo quando outra instância concluiu ou lança PolicyError se em andamento', async () => {
    const col = {
      updateOne: vi.fn().mockResolvedValue({ matchedCount: 0 }),
      findOneAndUpdate: vi.fn(),
      findOne: vi.fn().mockResolvedValueOnce({ ...submission, interviewQuestions: { questions: ['ok'] } }),
    } as unknown as Collection<SubmissionDoc>;

    expect(await generateDefenseStage(
      col, submission, 'interviewQuestions', {},
      (doc) => doc.interviewQuestions,
      async () => ({}),
    )).toEqual({ questions: ['ok'] });

    // Lease expirada durante generate (findOneAndUpdate retorna doc sem resultado) e findOne sem resultado -> PolicyError
    const col2 = {
      updateOne: vi.fn().mockResolvedValue({ matchedCount: 1 }),
      findOneAndUpdate: vi.fn().mockResolvedValue({ ...submission, interviewQuestions: undefined }),
      findOne: vi.fn().mockResolvedValue(null),
    } as unknown as Collection<SubmissionDoc>;

    await expect(generateDefenseStage(
      col2, submission, 'interviewQuestions', {},
      (doc) => doc.interviewQuestions,
      async () => ({}),
    )).rejects.toThrow(/está em andamento/);

    // findOneAndUpdate retorna null -> também cai no fallback
    const col3 = {
      updateOne: vi.fn().mockResolvedValue({ matchedCount: 1 }),
      findOneAndUpdate: vi.fn().mockResolvedValue(null),
      findOne: vi.fn().mockResolvedValue(null),
    } as unknown as Collection<SubmissionDoc>;

    await expect(generateDefenseStage(
      col3, submission, 'interviewQuestions', {},
      (doc) => doc.interviewQuestions,
      async () => ({}),
    )).rejects.toThrow(/está em andamento/);
  });
});
