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

import { evaluateDefense } from './defense-evaluation';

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
  source: 'exam', interviewCriteria: [{ id: 'c1', label: 'C1', evidence: 'ev' }],
  excerpts: [{ file: 'q1.py', text: 'dedup(rows)' }],
  interviewQuestions: {
    questions: [
      { questionId: 'q1', text: 'Pergunta 1 sobre dedup?', quote: 'dedup' },
      { questionId: 'q2', text: 'Pergunta 2 sobre rows?', quote: 'rows' },
    ],
  },
  followupQuestion: {
    questionId: 'acompanhamento',
    text: 'Como testou a reexecução?',
    quote: 'Usei chave natural',
    deliveryQuote: 'dedup(rows)',
  },
  ...overrides,
} as SubmissionDoc);

const validAnswers = [
  { questionIndex: 0, transcript: 'Usei chave natural para remover duplicatas.' },
  { questionIndex: 1, transcript: 'Conferi a receita diária por loja em centavos.' },
  { questionIndex: 2, transcript: 'Reexecutei o lote para validar idempotência.' },
];

const validModelOutput = {
  criteria: [
    { id: 'entendimento', justification: 'Demonstrou entendimento sólido da solução apresentada.', quote: 'Usei chave natural', score: 5 },
    { id: 'decisoes', justification: 'Justificou claramente os trade-offs adotados no pipeline.', quote: 'receita diária por loja', score: 4 },
    { id: 'coerencia', justification: 'Manteve coerência total entre código e explicação oral.', quote: 'validar idempotência', score: 5 },
  ],
};

describe('avaliação da defesa por rubrica no servidor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    mocked.db.mockResolvedValue({});
    mocked.getOwnDefenseAttempt.mockResolvedValue(baseAttempt());
    mocked.submissionNext.mockResolvedValue(baseSubmission());
    mocked.submissionUpdateOne.mockResolvedValue({ matchedCount: 1 });
    mocked.answersToArray.mockResolvedValue(validAnswers);
    vi.stubEnv('OPENAI_API_KEY', 'sk-test');
    vi.stubEnv('OPENAI_MODEL', 'gpt-4.1-mini');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('valida consentimento, entrega, avaliação prévia, transcrições e configuração', async () => {
    mocked.getOwnDefenseAttempt.mockResolvedValueOnce(baseAttempt({ consent: undefined }));
    await expect(evaluateDefense(session, attemptId.toHexString())).rejects.toThrow(/Aceite o termo/);

    mocked.submissionNext.mockResolvedValueOnce(null);
    await expect(evaluateDefense(session, attemptId.toHexString())).rejects.toThrow(/Entrega e perguntas/);

    const cached = { ...validModelOutput, points: 14, model: 'm', promptVersion: 'p', evaluatedAt: new Date() };
    mocked.submissionNext.mockResolvedValueOnce(baseSubmission({ defenseEvaluation: cached as never }));
    expect(await evaluateDefense(session, attemptId.toHexString())).toBe(cached);

    // Transcrições incompletas sem índices respondidos
    mocked.answersToArray.mockResolvedValueOnce([validAnswers[0]]);
    await expect(evaluateDefense(session, attemptId.toHexString())).rejects.toThrow(/Responda às três perguntas/);

    // Transcrições expiradas (índices 0,1,2 marcados mas textos ausentes)
    const reopen = new Date('2026-12-10T10:00:00Z');
    mocked.getOwnDefenseAttempt.mockResolvedValueOnce(baseAttempt({ defenseAnsweredIndices: [0, 1, 2], defenseReopenedAt: reopen }));
    mocked.submissionNext.mockResolvedValueOnce(baseSubmission({ followupGeneratedAt: new Date('2026-12-10T11:00:00Z') }));
    mocked.answersToArray.mockResolvedValueOnce([]);
    await expect(evaluateDefense(session, attemptId.toHexString())).rejects.toThrow(/expiraram antes da avaliação/);

    // Transcrição sem fala reconhecível
    mocked.answersToArray.mockResolvedValueOnce([
      { questionIndex: 0, transcript: '...' },
      validAnswers[1],
      validAnswers[2],
    ]);
    await expect(evaluateDefense(session, attemptId.toHexString())).rejects.toThrow(/fala reconhecível/);

    // Sem env do modelo
    vi.stubEnv('OPENAI_MODEL', '');
    await expect(evaluateDefense(session, attemptId.toHexString())).rejects.toThrow(/não configurado/);
  });

  it('avalia entrega exam e csv via OpenAI e trata erros HTTP/saída vazia', async () => {
    // Fonte exam
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ output: [{ content: [{ type: 'output_text', text: JSON.stringify(validModelOutput) }] }] }),
    }));
    mocked.submissionFindOneAndUpdate.mockImplementationOnce(async (_f: unknown, u: { $set: Partial<SubmissionDoc> }) => ({
      ...baseSubmission(), ...u.$set,
    }));
    const eval1 = await evaluateDefense(session, attemptId.toHexString());
    expect(eval1.points).toBe(14);

    // Fonte csv com evaluation e sem evaluation
    mocked.submissionNext.mockResolvedValueOnce(baseSubmission({
      source: 'csv',
      evaluation: { criteria: [{ id: 'c', label: 'L', weight: 1, passed: true, score: 1, evidence: 'ok' }], functionality: 1, critical: [] },
    } as Partial<SubmissionDoc>));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ output: [{ content: [{ type: 'output_text', text: JSON.stringify(validModelOutput) }] }] }),
    }));
    mocked.submissionFindOneAndUpdate.mockImplementationOnce(async (_f: unknown, u: { $set: Partial<SubmissionDoc> }) => ({
      ...baseSubmission(), ...u.$set,
    }));
    await evaluateDefense(session, attemptId.toHexString());

    mocked.submissionNext.mockResolvedValueOnce(baseSubmission({ source: 'csv', evaluation: undefined } as unknown as Partial<SubmissionDoc>));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: false, status: 502 }));
    await expect(evaluateDefense(session, attemptId.toHexString())).rejects.toThrow(/502/);

    // Modelo sem output_text
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ output: [{}] }) }));
    await expect(evaluateDefense(session, attemptId.toHexString())).rejects.toThrow(/não retornou rubrica/);
  });
});
