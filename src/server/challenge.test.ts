import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import { CONSENT_VERSION } from '@/domain/integrity';
import type { AttemptDoc } from './db';
import type { Session } from './session';

vi.mock('server-only', () => ({}));

const mocked = vi.hoisted(() => ({
  db: vi.fn(),
  getOwnAttempt: vi.fn(),
  PolicyError: class PolicyError extends Error {},
  attemptsUpdateOne: vi.fn(),
  submissionsFindOne: vi.fn(),
  submissionsInsertOne: vi.fn(),
  submissionsNext: vi.fn(),
  submissionsCount: vi.fn(),
}));

vi.mock('./db', () => ({
  db: mocked.db,
  col: {
    attempts: () => ({ updateOne: mocked.attemptsUpdateOne }),
    submissions: () => ({
      findOne: mocked.submissionsFindOne,
      insertOne: mocked.submissionsInsertOne,
      find: () => ({ sort: () => ({ limit: () => ({ next: mocked.submissionsNext }) }) }),
      countDocuments: mocked.submissionsCount,
    }),
  },
}));
vi.mock('./env', () => ({ env: () => ({ VARIANT_SECRET: 'v'.repeat(32) }) }));
vi.mock('./learning', () => ({ getOwnAttempt: mocked.getOwnAttempt, PolicyError: mocked.PolicyError }));

import { datasetFor, latestSubmission, MAX_SUBMISSIONS, submissionCount, submitOutputs } from './challenge';

const userId = new ObjectId();
const attemptId = new ObjectId();
const session: Session = { userId, role: 'student', name: 'Aluna' };

const liveAttempt = (overrides: Partial<AttemptDoc> = {}): AttemptDoc => ({
  _id: attemptId, userId, trackId: 'data-engineer', trackVersion: 1, state: 'in_progress', active: true,
  createdAt: new Date(), updatedAt: new Date(),
  consent: { version: CONSENT_VERSION, acceptedAt: new Date() },
  examSession: { id: 'sess-1', seenAt: new Date() },
  ...overrides,
});

const emptyFiles = { clean: null, dailyRevenue: null, rerun_clean: null, rerun_dailyRevenue: null };

describe('desafio Data Engineer (dataset e submissão de saídas)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.db.mockResolvedValue({});
    mocked.getOwnAttempt.mockResolvedValue(liveAttempt());
    mocked.attemptsUpdateOne.mockResolvedValue({ matchedCount: 1 });
    mocked.submissionsFindOne.mockResolvedValue(null);
    mocked.submissionsCount.mockResolvedValue(0);
    mocked.submissionsInsertOne.mockResolvedValue({ insertedId: new ObjectId() });
  });

  it('gera dataset para data-engineer com sessão ativa e recusa trilha/sessão inválidas', async () => {
    const { csv } = await datasetFor(session, attemptId.toHexString());
    expect(csv).toContain('order_id,order_date');

    mocked.getOwnAttempt.mockResolvedValueOnce(liveAttempt({ trackId: 'full-stack' }));
    await expect(datasetFor(session, attemptId.toHexString())).rejects.toThrow(/só para a trilha Data Engineer/);

    mocked.getOwnAttempt.mockResolvedValueOnce(liveAttempt({ examSession: undefined }));
    await expect(datasetFor(session, attemptId.toHexString())).rejects.toThrow(/Inicie a prova/);
  });

  it('envia arquivos, respeita reserva, limite e estado da defesa, e libera reserva no finally', async () => {
    const cleanFile = new File(['order_id,order_date\nP1,2026-01-01\n'], 'clean.csv', { type: 'text/csv' });
    const doc = await submitOutputs(session, attemptId.toHexString(), { ...emptyFiles, clean: cleanFile });
    expect(doc.sizes.clean).toBe(cleanFile.size);
    expect(doc.excerpts).toHaveLength(1);
    expect(mocked.submissionsInsertOne).toHaveBeenCalledTimes(1);
    expect(mocked.attemptsUpdateOne).toHaveBeenCalledTimes(2);

    // Conta diferente
    mocked.getOwnAttempt.mockResolvedValueOnce(liveAttempt({ userId: new ObjectId() }));
    await expect(submitOutputs(session, attemptId.toHexString(), emptyFiles)).rejects.toThrow(/Só o aluno envia/);

    // Tentativa não in_progress
    mocked.getOwnAttempt.mockResolvedValueOnce(liveAttempt({ state: 'submitted' }));
    await expect(submitOutputs(session, attemptId.toHexString(), emptyFiles)).rejects.toThrow(/não aceita novos envios/);

    // Reserva já ocupada
    mocked.attemptsUpdateOne.mockResolvedValueOnce({ matchedCount: 0 });
    await expect(submitOutputs(session, attemptId.toHexString(), emptyFiles)).rejects.toThrow(/defesa já começou ou outro envio/);

    // Defesa já iniciou com perguntas
    mocked.attemptsUpdateOne.mockResolvedValueOnce({ matchedCount: 1 }).mockResolvedValueOnce({ matchedCount: 1 });
    mocked.submissionsFindOne.mockResolvedValueOnce({ _id: new ObjectId() });
    await expect(submitOutputs(session, attemptId.toHexString(), emptyFiles)).rejects.toThrow(/entrega está encerrada/);

    // Limite de envios atingido
    mocked.attemptsUpdateOne.mockResolvedValueOnce({ matchedCount: 1 }).mockResolvedValueOnce({ matchedCount: 1 });
    mocked.submissionsCount.mockResolvedValueOnce(MAX_SUBMISSIONS);
    await expect(submitOutputs(session, attemptId.toHexString(), emptyFiles)).rejects.toThrow(/Limite de/);
  });

  it('consulta última entrega pública e contagem de envios', async () => {
    mocked.submissionsNext.mockResolvedValueOnce(null);
    expect(await latestSubmission(attemptId)).toBeNull();

    mocked.submissionsNext.mockResolvedValueOnce({
      _id: new ObjectId(),
      evaluation: {
        criteria: [{ id: 'receita_diaria', label: 'Receita', weight: 2, passed: false, score: 0, evidence: 'detalhe' }],
        functionality: 0,
        critical: [],
      },
    });
    const latest = await latestSubmission(attemptId);
    expect(latest?.evaluation.criteria[0].evidence).toContain('divergências');

    mocked.submissionsCount.mockResolvedValueOnce(3);
    expect(await submissionCount(attemptId)).toBe(3);
  });
});
