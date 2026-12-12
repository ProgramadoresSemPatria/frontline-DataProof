import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MongoServerError, ObjectId } from 'mongodb';
import type { DefenseAnswerDoc, AttemptDoc } from './db';
import type { Session } from './session';
import { transcribeAnswer, TRANSCRIPTION_PROCESSING_LEASE_MS } from './transcription';

vi.mock('server-only', () => ({}));
const mocked = vi.hoisted(() => ({
  db: vi.fn(), getOwnAttempt: vi.fn(), audioDurationSeconds: vi.fn(),
  answerFindOne: vi.fn(), answerInsertOne: vi.fn(), answerUpdateOne: vi.fn(), answerDeleteOne: vi.fn(),
  attemptUpdateOne: vi.fn(), submissionNext: vi.fn(),
}));
vi.mock('./db', () => ({ db: mocked.db, col: {
  submissions: () => ({ find: () => ({ sort: () => ({ limit: () => ({ next: mocked.submissionNext }) }) }) }),
  defenseAnswers: () => ({ findOne: mocked.answerFindOne, insertOne: mocked.answerInsertOne,
    updateOne: mocked.answerUpdateOne, deleteOne: mocked.answerDeleteOne }),
  attempts: () => ({ updateOne: mocked.attemptUpdateOne }),
} }));
vi.mock('./learning', () => ({ getOwnAttempt: mocked.getOwnAttempt, PolicyError: class PolicyError extends Error {} }));
vi.mock('./audio-duration', () => ({ audioDurationSeconds: mocked.audioDurationSeconds, MAX_ANSWER_SECONDS: 75 }));
vi.mock('@/domain/integrity', () => ({ hasConsent: () => true }));

const userId = new ObjectId();
const attemptId = new ObjectId();
const submissionId = new ObjectId();
const session: Session = { userId, role: 'student', name: 'Aluno' };
const transcript = 'Removi duplicatas pela chave do pedido e conferi a soma de receita diária.';

type Filter = { _id?: ObjectId; attemptId?: ObjectId; questionIndex?: number; status?: string;
  createdAt?: Date | { $lte?: Date; $lt?: Date; $gte?: Date }; expiresAt?: { $gt: Date } };

describe('posse da transcrição', () => {
  let stored: DefenseAnswerDoc | null;
  let marked: number;

  beforeEach(() => {
    vi.clearAllMocks();
    stored = null;
    marked = 0;
    mocked.db.mockResolvedValue({});
    mocked.getOwnAttempt.mockImplementation(async () => ({
      _id: attemptId, userId, trackId: 'data-engineer', state: 'submitted', submittedAt: new Date(),
      consent: {}, defenseAnsweredIndices: [],
    }) as unknown as AttemptDoc);
    mocked.submissionNext.mockResolvedValue({ _id: submissionId, interviewQuestions: { questions: ['Pergunta 1', 'Pergunta 2'] } });
    mocked.audioDurationSeconds.mockResolvedValue(3);
    mocked.answerFindOne.mockImplementation(async (filter: Filter) => {
      if (!stored || (filter.attemptId && !stored.attemptId.equals(filter.attemptId)) ||
        (filter.questionIndex !== undefined && stored.questionIndex !== filter.questionIndex) ||
        (filter.status && stored.status !== filter.status)) return null;
      if (filter.createdAt instanceof Date && stored.createdAt.getTime() !== filter.createdAt.getTime()) return null;
      if (filter.createdAt && !(filter.createdAt instanceof Date)) {
        const { $lte, $lt, $gte } = filter.createdAt;
        if (($lte && stored.createdAt > $lte) || ($lt && stored.createdAt >= $lt) || ($gte && stored.createdAt < $gte)) return null;
      }
      if (filter.expiresAt?.$gt && stored.expiresAt <= filter.expiresAt.$gt) return null;
      return { ...stored };
    });
    mocked.answerInsertOne.mockImplementation(async (claim: DefenseAnswerDoc) => {
      if (stored) throw new MongoServerError({ ok: 0, code: 11000, errmsg: 'duplicate key' });
      stored = { ...claim };
      return { insertedId: claim._id };
    });
    mocked.answerUpdateOne.mockImplementation(async (filter: Filter, update: { $set: Partial<DefenseAnswerDoc>; $unset?: { transcript: string } }) => {
      if (!stored || (filter._id && !stored._id.equals(filter._id)) ||
        (filter.status && stored.status !== filter.status) ||
        (filter.createdAt instanceof Date && stored.createdAt.getTime() !== filter.createdAt.getTime())) return { matchedCount: 0 };
      stored = { ...stored, ...update.$set };
      if (update.$unset) delete stored.transcript;
      return { matchedCount: 1 };
    });
    mocked.answerDeleteOne.mockImplementation(async (filter: Filter) => {
      if (stored && filter._id?.equals(stored._id) && filter.status === stored.status &&
        filter.createdAt instanceof Date && filter.createdAt.getTime() === stored.createdAt.getTime()) stored = null;
      return { deletedCount: stored ? 0 : 1 };
    });
    mocked.attemptUpdateOne.mockImplementation(async () => { marked++; return { matchedCount: 1 }; });
    vi.stubEnv('OPENAI_API_KEY', 'test-key');
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ text: transcript }) })));
  });

  it('retoma uma claim órfã depois do prazo curto, sem esperar o TTL de sete dias', async () => {
    stored = { _id: new ObjectId(), attemptId, submissionId, userId, questionIndex: 0,
      status: 'processing', createdAt: new Date(Date.now() - TRANSCRIPTION_PROCESSING_LEASE_MS - 1),
      expiresAt: new Date(Date.now() + 6 * 86_400_000) };

    expect(await transcribeAnswer(session, attemptId.toHexString(), 0, 'audio/webm', new Uint8Array([1]))).toBe(transcript);
    expect(stored?.status).toBe('complete');
    expect(stored?.transcript).toBe(transcript);
    expect(marked).toBe(1);
  });

  it('só uma das chamadas simultâneas assume a claim órfã', async () => {
    stored = { _id: new ObjectId(), attemptId, submissionId, userId, questionIndex: 0,
      status: 'processing', createdAt: new Date(Date.now() - TRANSCRIPTION_PROCESSING_LEASE_MS - 1),
      expiresAt: new Date(Date.now() + 6 * 86_400_000) };

    const results = await Promise.allSettled([0, 1].map(() =>
      transcribeAnswer(session, attemptId.toHexString(), 0, 'audio/webm', new Uint8Array([1]))));
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter(result => result.status === 'rejected')).toHaveLength(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(stored?.transcript).toBe(transcript);
    expect(marked).toBe(1);
  });
});
