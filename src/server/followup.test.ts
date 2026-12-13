import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import { CONSENT_VERSION } from '@/domain/integrity';
import type { AttemptDoc, SubmissionDoc } from './db';
import type { Session } from './session';

vi.mock('server-only', () => ({}));

const mocked = vi.hoisted(() => ({
  db: vi.fn(),
  getOwnDefenseAttempt: vi.fn(),
  PolicyError: class PolicyError extends Error {},
  submissionNext: vi.fn(),
  submissionUpdateOne: vi.fn(),
  submissionFindOneAndUpdate: vi.fn(),
  submissionFindOne: vi.fn(),
  answersToArray: vi.fn(),
}));

vi.mock('./db', () => ({
  db: mocked.db,
  col: {
    submissions: () => ({
      find: () => ({ sort: () => ({ limit: () => ({ next: mocked.submissionNext }) }) }),
      updateOne: mocked.submissionUpdateOne,
      findOneAndUpdate: mocked.submissionFindOneAndUpdate,
      findOne: mocked.submissionFindOne,
    }),
    defenseAnswers: () => ({ find: () => ({ toArray: mocked.answersToArray }) }),
  },
}));
vi.mock('./defense-attempt', () => ({ getOwnDefenseAttempt: mocked.getOwnDefenseAttempt }));
vi.mock('./learning', () => ({ PolicyError: mocked.PolicyError }));

import { currentFollowup, getFollowupQuestion } from './followup';

const userId = new ObjectId();
const attemptId = new ObjectId();
const submissionId = new ObjectId();
const session: Session = { userId, role: 'student', name: 'Aluna' };

const baseAttempt = (overrides: Partial<AttemptDoc> = {}): AttemptDoc => ({
  _id: attemptId, userId, trackId: 'data-engineer', trackVersion: 1,
  state: 'submitted', active: false, submittedAt: new Date(),
  consent: { version: CONSENT_VERSION, acceptedAt: new Date() },
  createdAt: new Date(), updatedAt: new Date(),
  ...overrides,
});

const baseSubmission = (overrides: Partial<SubmissionDoc> = {}): SubmissionDoc => ({
  _id: submissionId, attemptId, userId, sizes: {}, evaluatorVersion: 'v1', createdAt: new Date(),
  source: 'exam', interviewCriteria: [],
  excerpts: [{ file: 'q1.py', text: 'dedup_by_order_id(rows)' }],
  interviewQuestions: {
    questions: [
      { questionId: 'q1', text: 'Por que deduplicou assim?', quote: 'dedup_by_order_id' },
      { questionId: 'q2', text: 'Como testaria a reexecução?', quote: 'rows' },
    ],
  },
  ...overrides,
} as SubmissionDoc);

const validFollowup = {
  questionId: 'acompanhamento' as const,
  text: 'Você citou dedup_by_order_id(rows); como garante idempotência?',
  quote: 'Usei chave natural do pedido para deduplicar',
  deliveryQuote: 'dedup_by_order_id(rows)',
};

describe('geração da pergunta de acompanhamento da defesa', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    mocked.db.mockResolvedValue({});
    mocked.getOwnDefenseAttempt.mockResolvedValue(baseAttempt());
    mocked.submissionNext.mockResolvedValue(baseSubmission());
    mocked.submissionUpdateOne.mockResolvedValue({ matchedCount: 1 });
    mocked.answersToArray.mockResolvedValue([
      { questionIndex: 0, transcript: 'Usei chave natural do pedido para deduplicar.' },
      { questionIndex: 1, transcript: 'Conferi a soma diária após a reexecução.' },
    ]);
    vi.stubEnv('OPENAI_API_KEY', 'sk-test');
    vi.stubEnv('OPENAI_MODEL', 'gpt-4.1-mini');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('currentFollowup respeita defenseReopenedAt', () => {
    const t1 = new Date('2026-12-10T10:00:00Z');
    const t2 = new Date('2026-12-10T12:00:00Z');
    expect(currentFollowup(baseSubmission(), baseAttempt())).toBeNull();
    expect(currentFollowup(baseSubmission({ followupQuestion: validFollowup }), baseAttempt())).toEqual(validFollowup);
    expect(currentFollowup(
      baseSubmission({ followupQuestion: validFollowup, followupGeneratedAt: t1 }),
      baseAttempt({ defenseReopenedAt: t2 }),
    )).toBeNull();
    expect(currentFollowup(
      baseSubmission({ followupQuestion: validFollowup, followupGeneratedAt: t2 }),
      baseAttempt({ defenseReopenedAt: t1 }),
    )).toEqual(validFollowup);
  });

  it('valida pré-condições e reaproveita acompanhamento existente', async () => {
    mocked.getOwnDefenseAttempt.mockResolvedValueOnce(baseAttempt({ consent: undefined }));
    await expect(getFollowupQuestion(session, attemptId.toHexString())).rejects.toThrow(/Aceite o termo/);

    mocked.submissionNext.mockResolvedValueOnce(null);
    await expect(getFollowupQuestion(session, attemptId.toHexString())).rejects.toThrow(/Entrega e perguntas/);

    mocked.submissionNext.mockResolvedValueOnce(baseSubmission({ followupQuestion: validFollowup }));
    expect(await getFollowupQuestion(session, attemptId.toHexString())).toEqual(validFollowup);

    // Falta resposta
    mocked.answersToArray.mockResolvedValueOnce([{ questionIndex: 0, transcript: 'ok' }]);
    await expect(getFollowupQuestion(session, attemptId.toHexString())).rejects.toThrow(/duas perguntas/);

    // Sem trechos reconhecíveis na fala
    mocked.answersToArray.mockResolvedValueOnce([
      { questionIndex: 0, transcript: 'a' },
      { questionIndex: 1, transcript: 'b' },
    ]);
    await expect(getFollowupQuestion(session, attemptId.toHexString())).rejects.toThrow(/trechos reconhecíveis/);

    // Sem env do modelo
    vi.stubEnv('OPENAI_API_KEY', '');
    await expect(getFollowupQuestion(session, attemptId.toHexString())).rejects.toThrow(/não configurado/);
  });

  it('gera acompanhamento via OpenAI (incluindo defesa reaberta) e trata falhas de resposta', async () => {
    const reopen = new Date('2026-12-10T10:00:00Z');
    mocked.getOwnDefenseAttempt.mockResolvedValueOnce(baseAttempt({ defenseReopenedAt: reopen }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ output: [{ content: [{ type: 'output_text', text: JSON.stringify(validFollowup) }] }] }),
    }));
    mocked.submissionFindOneAndUpdate.mockImplementationOnce(async (_f: unknown, u: { $set: Partial<SubmissionDoc> }) => ({
      ...baseSubmission(), ...u.$set,
    }));

    const generated = await getFollowupQuestion(session, attemptId.toHexString());
    expect(generated.questionId).toBe('acompanhamento');

    // HTTP error
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: false, status: 503 }));
    await expect(getFollowupQuestion(session, attemptId.toHexString())).rejects.toThrow(/503/);

    // Resposta sem output_text
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ output: [{}] }),
    }));
    await expect(getFollowupQuestion(session, attemptId.toHexString())).rejects.toThrow(/não retornou acompanhamento/);
  });
});
