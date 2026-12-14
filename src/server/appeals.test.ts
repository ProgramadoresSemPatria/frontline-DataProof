import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MongoServerError, ObjectId } from 'mongodb';
import type { AttemptDoc } from './db';

vi.mock('server-only', () => ({}));
const mocked = vi.hoisted(() => ({
  db: vi.fn(),
  isCurrentAdmin: vi.fn(),
  getOwnAttempt: vi.fn(),
  NotFoundError: class NotFoundError extends Error {},
  PolicyError: class PolicyError extends Error {},
  findAppeal: vi.fn(),
  findAppealsNext: vi.fn(),
  findAppealsToArray: vi.fn(),
  insertAppeal: vi.fn(),
  updateAppeal: vi.fn(),
  findDecision: vi.fn(),
  findAttempt: vi.fn(),
  updateAttempt: vi.fn(),
  submissionNext: vi.fn(),
  countAnswers: vi.fn(),
  issue: vi.fn(),
  advance: vi.fn(),
}));
vi.mock('./credential', () => ({ issueCredentialAutomatically: mocked.issue }));
vi.mock('./attempt-state', () => ({ advanceAttemptState: mocked.advance }));
vi.mock('./session', () => ({ isCurrentAdmin: mocked.isCurrentAdmin }));
vi.mock('./learning', () => ({
  getOwnAttempt: mocked.getOwnAttempt,
  NotFoundError: mocked.NotFoundError,
  PolicyError: mocked.PolicyError,
  toId: (id: string) => (ObjectId.isValid(id) ? new ObjectId(id) : null),
}));
vi.mock('./db', () => ({
  db: mocked.db,
  col: {
    appeals: () => ({
      findOne: mocked.findAppeal,
      find: () => ({
        sort: () => ({
          limit: () => ({ next: mocked.findAppealsNext }),
          toArray: mocked.findAppealsToArray,
        }),
      }),
      insertOne: mocked.insertAppeal,
      updateOne: mocked.updateAppeal,
    }),
    decisions: () => ({ findOne: mocked.findDecision }),
    attempts: () => ({ findOne: mocked.findAttempt, updateOne: mocked.updateAttempt }),
    submissions: () => ({ find: () => ({ sort: () => ({ limit: () => ({ next: mocked.submissionNext }) }) }) }),
    defenseAnswers: () => ({ countDocuments: mocked.countAnswers }),
  },
}));

import {
  canRequestDefenseReview,
  getAppealForReview,
  getOwnAppeal,
  listPendingAppeals,
  requestDefenseReview,
  reviewAppeal,
  submitAppeal,
} from './appeals';

const userId = new ObjectId();
const attemptId = new ObjectId();
const admin = { userId: new ObjectId(), role: 'admin' as const, name: 'Admin' };
const student = { userId, role: 'student' as const, name: 'Aluna' };
const appealId = new ObjectId();
const decisionId = new ObjectId();
const reason = 'Revisei as evidências e a nota da tentativa detalhadamente.';

const baseAttempt = (overrides: Partial<AttemptDoc> = {}): AttemptDoc => ({
  _id: attemptId, userId, trackId: 'data-engineer', trackVersion: 1,
  state: 'submitted', active: false, defenseAnsweredIndices: [0, 1],
  createdAt: new Date(), updatedAt: new Date(),
  ...overrides,
});

describe('contestações, revisão de defesa expirada e revisão humana', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.db.mockResolvedValue({});
    mocked.isCurrentAdmin.mockResolvedValue(true);
    mocked.getOwnAttempt.mockResolvedValue(baseAttempt());
    mocked.findAppeal.mockResolvedValue({ _id: appealId, decisionId, attemptId, kind: undefined });
    mocked.findDecision.mockResolvedValue({ _id: decisionId, score: { passed: false } });
    mocked.updateAppeal.mockResolvedValue({ matchedCount: 1 });
    mocked.updateAttempt.mockResolvedValue({ matchedCount: 1 });
    mocked.insertAppeal.mockResolvedValue({ insertedId: appealId });
    mocked.submissionNext.mockResolvedValue({ _id: new ObjectId(), interviewQuestions: { questions: [] } });
    mocked.countAnswers.mockResolvedValue(1);
  });

  it('não aprova por revisão humana quando a nota falhou', async () => {
    await expect(reviewAppeal(admin, String(appealId), { outcome: 'aprovar', reason }))
      .rejects.toThrow('nota abaixo dos critérios');
    expect(mocked.updateAppeal).not.toHaveBeenCalled();
  });

  it('aceita aprovação após revisão quando a nota passou', async () => {
    mocked.findDecision.mockResolvedValue({ _id: decisionId, score: { passed: true } });
    await expect(reviewAppeal(admin, String(appealId), { outcome: 'aprovar', reason })).resolves.toBeUndefined();
    expect(mocked.updateAppeal).toHaveBeenCalledOnce();
    expect(mocked.issue).toHaveBeenCalledWith(attemptId);
  });

  it('não emite certificado quando a revisão reprova ou anula', async () => {
    for (const outcome of ['reprovar', 'anular'] as const) {
      await expect(reviewAppeal(admin, String(appealId), { outcome, reason })).resolves.toBeUndefined();
    }
    expect(mocked.issue).not.toHaveBeenCalled();
  });

  it('não emite quando a contestação já tinha sido revisada', async () => {
    mocked.findDecision.mockResolvedValue({ _id: decisionId, score: { passed: true } });
    mocked.updateAppeal.mockResolvedValue({ matchedCount: 0 });
    await expect(reviewAppeal(admin, String(appealId), { outcome: 'aprovar', reason })).rejects.toThrow('já revisada');
    expect(mocked.issue).not.toHaveBeenCalled();
  });

  it('contestação aberta põe a tentativa em revisão e a revisão humana decide o estado final', async () => {
    mocked.findDecision.mockResolvedValue({ _id: decisionId, score: { passed: true } });
    await submitAppeal(student, String(attemptId), reason);
    expect(mocked.advance).toHaveBeenLastCalledWith({}, attemptId, ['submitted', 'approved', 'failed'], 'awaiting_review');
    for (const [outcome, state] of [['aprovar', 'approved'], ['reprovar', 'failed'], ['anular', 'failed']] as const) {
      await reviewAppeal(admin, String(appealId), { outcome, reason });
      expect(mocked.advance).toHaveBeenLastCalledWith({}, attemptId, ['awaiting_review', 'submitted'], state);
    }
    mocked.advance.mockClear();
    mocked.findAppeal.mockResolvedValue({ _id: appealId, decisionId: attemptId, attemptId, kind: 'expired_defense' });
    mocked.findAttempt.mockResolvedValue(baseAttempt());
    await reviewAppeal(admin, String(appealId), { outcome: 'nova_defesa', reason });
    expect(mocked.advance).not.toHaveBeenCalled();
  });

  it('ex-admin não revisa contestação apesar do papel no cookie', async () => {
    mocked.isCurrentAdmin.mockResolvedValue(false);
    await expect(reviewAppeal(admin, String(appealId), { outcome: 'reprovar', reason }))
      .rejects.toThrow('Acesso restrito');
    expect(mocked.findAppeal).not.toHaveBeenCalled();
  });

  it('getOwnAppeal reabre defesa quando expired_defense foi aprovado com nova_defesa', async () => {
    const expiredAppeal = { _id: appealId, kind: 'expired_defense', review: { outcome: 'nova_defesa' } };
    mocked.findAppealsNext.mockResolvedValueOnce(expiredAppeal);
    expect(await getOwnAppeal(student, attemptId.toHexString())).toBe(expiredAppeal);
    expect(mocked.updateAttempt).toHaveBeenCalledTimes(1);

    mocked.findAppealsNext.mockResolvedValueOnce(null);
    expect(await getOwnAppeal(student, attemptId.toHexString())).toBeNull();
  });

  it('canRequestDefenseReview e requestDefenseReview validam elegibilidade e duplicidade', async () => {
    mocked.findDecision.mockResolvedValue(null);
    expect(await canRequestDefenseReview(student, attemptId.toHexString())).toBe(true);

    mocked.getOwnAttempt.mockResolvedValueOnce(baseAttempt({ userId: new ObjectId() }));
    expect(await canRequestDefenseReview(student, attemptId.toHexString())).toBe(false);

    mocked.submissionNext.mockResolvedValueOnce(null);
    expect(await canRequestDefenseReview(student, attemptId.toHexString())).toBe(false);

    mocked.findDecision.mockResolvedValueOnce({ _id: decisionId });
    expect(await canRequestDefenseReview(student, attemptId.toHexString())).toBe(false);

    await requestDefenseReview(student, attemptId.toHexString());
    expect(mocked.insertAppeal).toHaveBeenCalledTimes(1);

    // Outra conta
    mocked.getOwnAttempt.mockResolvedValueOnce(baseAttempt({ userId: new ObjectId() }));
    await expect(requestDefenseReview(student, attemptId.toHexString())).rejects.toThrow(/própria defesa/);

    // Não elegível
    mocked.countAnswers.mockResolvedValueOnce(2);
    await expect(requestDefenseReview(student, attemptId.toHexString())).rejects.toThrow(/não está disponível/);

    // Já solicitada (11000) e erro não-11000
    mocked.insertAppeal.mockRejectedValueOnce(new MongoServerError({ message: 'dup', code: 11000 }));
    await expect(requestDefenseReview(student, attemptId.toHexString())).rejects.toThrow(/já foi solicitada/);

    mocked.insertAppeal.mockRejectedValueOnce(new Error('erro db'));
    await expect(requestDefenseReview(student, attemptId.toHexString())).rejects.toThrow('erro db');
  });

  it('submitAppeal valida dono, existência de decisão e duplicidade', async () => {
    await submitAppeal(student, attemptId.toHexString(), reason);
    expect(mocked.insertAppeal).toHaveBeenCalledTimes(1);

    mocked.getOwnAttempt.mockResolvedValueOnce(baseAttempt({ userId: new ObjectId() }));
    await expect(submitAppeal(student, attemptId.toHexString(), reason)).rejects.toThrow(/própria decisão/);

    mocked.findDecision.mockResolvedValueOnce(null);
    await expect(submitAppeal(student, attemptId.toHexString(), reason)).rejects.toThrow(/não existe decisão/);

    mocked.insertAppeal.mockRejectedValueOnce(new MongoServerError({ message: 'dup', code: 11000 }));
    await expect(submitAppeal(student, attemptId.toHexString(), reason)).rejects.toThrow(/já foi contestada/);

    mocked.insertAppeal.mockRejectedValueOnce(new Error('erro db'));
    await expect(submitAppeal(student, attemptId.toHexString(), reason)).rejects.toThrow('erro db');
  });

  it('listPendingAppeals, getAppealForReview e reviewAppeal cobrem todos os caminhos administrativos', async () => {
    mocked.findAppealsToArray.mockResolvedValueOnce([{ _id: appealId }]);
    expect(await listPendingAppeals(admin)).toHaveLength(1);

    mocked.isCurrentAdmin.mockResolvedValueOnce(false);
    await expect(listPendingAppeals(admin)).rejects.toThrow('Acesso restrito');

    // getAppealForReview: id inválido, não-admin, não encontrada, sem decisão, normal, expired_defense
    await expect(getAppealForReview(admin, 'invalido')).rejects.toBeInstanceOf(mocked.NotFoundError);
    mocked.isCurrentAdmin.mockResolvedValueOnce(false);
    await expect(getAppealForReview(admin, String(appealId))).rejects.toThrow('Acesso restrito');
    mocked.findAppeal.mockResolvedValueOnce(null);
    await expect(getAppealForReview(admin, String(appealId))).rejects.toBeInstanceOf(mocked.NotFoundError);
    mocked.findDecision.mockResolvedValueOnce(null);
    await expect(getAppealForReview(admin, String(appealId))).rejects.toBeInstanceOf(mocked.NotFoundError);

    const normal = await getAppealForReview(admin, String(appealId));
    expect(normal.decision?._id).toEqual(decisionId);

    mocked.findAppeal.mockResolvedValueOnce({ _id: appealId, attemptId, kind: 'expired_defense', review: { outcome: 'nova_defesa' } });
    const expired = await getAppealForReview(admin, String(appealId));
    expect(expired.decision).toBeNull();
    expect(mocked.updateAttempt).toHaveBeenCalledTimes(1);

    // reviewAppeal: id inválido, não encontrada, outcome incompatível, expired_defense já reaberta, decisão ausente, já revisada, expired_defense sucesso
    await expect(reviewAppeal(admin, 'invalido', { outcome: 'reprovar', reason })).rejects.toBeInstanceOf(mocked.NotFoundError);

    mocked.findAppeal.mockResolvedValueOnce(null);
    await expect(reviewAppeal(admin, String(appealId), { outcome: 'reprovar', reason })).rejects.toBeInstanceOf(mocked.NotFoundError);

    await expect(reviewAppeal(admin, String(appealId), { outcome: 'nova_defesa', reason })).rejects.toThrow(/Resultado incompatível/);

    mocked.findAppeal.mockResolvedValueOnce({ _id: appealId, attemptId, kind: 'expired_defense' });
    await expect(reviewAppeal(admin, String(appealId), { outcome: 'reprovar', reason })).rejects.toThrow(/Resultado incompatível/);

    mocked.findAppeal.mockResolvedValueOnce({ _id: appealId, attemptId, kind: 'expired_defense' });
    mocked.findAttempt.mockResolvedValueOnce(baseAttempt({ defenseReopenedAt: new Date() }));
    await expect(reviewAppeal(admin, String(appealId), { outcome: 'nova_defesa', reason })).rejects.toThrow(/Defesa já reaberta/);

    mocked.findDecision.mockResolvedValueOnce(null);
    await expect(reviewAppeal(admin, String(appealId), { outcome: 'aprovar', reason })).rejects.toBeInstanceOf(mocked.NotFoundError);

    mocked.updateAppeal.mockResolvedValueOnce({ matchedCount: 0 });
    await expect(reviewAppeal(admin, String(appealId), { outcome: 'reprovar', reason })).rejects.toThrow(/já revisada/);

    // expired_defense revisada com sucesso (e reaberta) + releitura idempotente quando já tinha review nova_defesa
    mocked.findAppeal.mockResolvedValueOnce({ _id: appealId, attemptId, kind: 'expired_defense' });
    mocked.findAttempt.mockResolvedValueOnce(baseAttempt());
    await reviewAppeal(admin, String(appealId), { outcome: 'nova_defesa', reason });
    expect(mocked.updateAttempt).toHaveBeenCalledTimes(2);

    mocked.findAppeal.mockResolvedValueOnce({
      _id: appealId, attemptId, kind: 'expired_defense', review: { outcome: 'nova_defesa' },
    });
    mocked.updateAppeal.mockResolvedValueOnce({ matchedCount: 0 });
    await reviewAppeal(admin, String(appealId), { outcome: 'nova_defesa', reason });
    expect(mocked.updateAttempt).toHaveBeenCalledTimes(3);
  });
});
