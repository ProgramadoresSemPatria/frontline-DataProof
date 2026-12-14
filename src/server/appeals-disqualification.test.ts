import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MongoServerError, ObjectId } from 'mongodb';
import { getAppealForReview, reviewAppeal, submitDisqualificationAppeal } from './appeals';

vi.mock('server-only', () => ({}));
const mocked = vi.hoisted(() => ({
  db: vi.fn(),
  isCurrentAdmin: vi.fn(),
  getOwnAttempt: vi.fn(),
  findAppeal: vi.fn(),
  insertAppeal: vi.fn(),
  findDecision: vi.fn(),
  findAttempt: vi.fn(),
  updateAppeal: vi.fn(),
}));
vi.mock('./attempt-state', () => ({ advanceAttemptState: async () => true }));
vi.mock('./session', () => ({ isCurrentAdmin: mocked.isCurrentAdmin }));
vi.mock('./learning', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./learning')>();
  return { ...actual, getOwnAttempt: mocked.getOwnAttempt };
});
vi.mock('./db', () => ({ db: mocked.db, col: {
  appeals: () => ({ findOne: mocked.findAppeal, insertOne: mocked.insertAppeal, updateOne: mocked.updateAppeal }),
  decisions: () => ({ findOne: mocked.findDecision }),
  attempts: () => ({ findOne: mocked.findAttempt }),
} }));

const admin = { userId: new ObjectId(), role: 'admin' as const, name: 'Admin' };
const student = { userId: new ObjectId(), role: 'student' as const, name: 'Aluna' };
const attemptId = new ObjectId();
const appealId = new ObjectId();
const decisionId = new ObjectId();
const reason = 'Revisei as evidências e a nota da tentativa.';

describe('revisão humana de contestação', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.db.mockResolvedValue({});
    mocked.isCurrentAdmin.mockResolvedValue(true);
    mocked.findAppeal.mockResolvedValue({ _id: appealId, decisionId, kind: undefined });
    mocked.findDecision.mockResolvedValue({ _id: decisionId, score: { passed: false } });
    mocked.updateAppeal.mockResolvedValue({ matchedCount: 1 });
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
  });

  it('ex-admin não revisa contestação apesar do papel no cookie', async () => {
    mocked.isCurrentAdmin.mockResolvedValue(false);
    await expect(reviewAppeal(admin, String(appealId), { outcome: 'reprovar', reason }))
      .rejects.toThrow('Acesso restrito');
    expect(mocked.findAppeal).not.toHaveBeenCalled();
  });

  it('aceita revisão de desclassificação com nova_tentativa ou manter_desclassificacao', async () => {
    mocked.findAppeal.mockResolvedValue({ _id: appealId, decisionId: attemptId, attemptId, kind: 'disqualification' });
    await expect(reviewAppeal(admin, String(appealId), { outcome: 'nova_tentativa', reason })).resolves.toBeUndefined();
    expect(mocked.updateAppeal).toHaveBeenCalledOnce();
  });

  it('recusa aprovar contestação de desclassificação sem decisão/nota', async () => {
    mocked.findAppeal.mockResolvedValue({ _id: appealId, decisionId: attemptId, attemptId, kind: 'disqualification' });
    await expect(reviewAppeal(admin, String(appealId), { outcome: 'aprovar', reason }))
      .rejects.toThrow('Resultado incompatível');
    expect(mocked.updateAppeal).not.toHaveBeenCalled();
  });

  it('carrega dados da tentativa ao abrir contestação de desclassificação no admin', async () => {
    mocked.findAppeal.mockResolvedValue({ _id: appealId, decisionId: attemptId, attemptId, kind: 'disqualification' });
    mocked.findAttempt.mockResolvedValue({ _id: attemptId, state: 'disqualified', disqualification: { reason: 'trocou_aba', at: new Date() } });
    const result = await getAppealForReview(admin, String(appealId));
    expect(result.decision).toBeNull();
    expect(result.attempt?._id).toEqual(attemptId);
  });
});

describe('contestação de desclassificação por integridade', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.db.mockResolvedValue({});
    mocked.getOwnAttempt.mockResolvedValue({ _id: attemptId, userId: student.userId, state: 'disqualified' });
    mocked.insertAppeal.mockResolvedValue({ insertedId: appealId });
  });

  it('registra contestação para tentativa própria desclassificada', async () => {
    await expect(submitDisqualificationAppeal(student, String(attemptId), 'A janela perdeu foco por notificação do sistema operacional.'))
      .resolves.toBeUndefined();
    expect(mocked.insertAppeal).toHaveBeenCalledWith(expect.objectContaining({
      decisionId: attemptId,
      attemptId,
      kind: 'disqualification',
      userId: student.userId,
    }));
  });

  it('recusa contestação quando a tentativa não está desclassificada', async () => {
    mocked.getOwnAttempt.mockResolvedValue({ _id: attemptId, userId: student.userId, state: 'in_progress' });
    await expect(submitDisqualificationAppeal(student, String(attemptId), 'A janela perdeu foco por notificação do sistema operacional.'))
      .rejects.toThrow('Só tentativas desclassificadas');
    expect(mocked.insertAppeal).not.toHaveBeenCalled();
  });

  it('recusa contestação feita por outro usuário (ex.: admin)', async () => {
    await expect(submitDisqualificationAppeal(admin, String(attemptId), 'Tentando contestar a tentativa de outra pessoa.'))
      .rejects.toThrow('Só o aluno contesta');
    expect(mocked.insertAppeal).not.toHaveBeenCalled();
  });

  it('impede contestação duplicada da mesma desclassificação', async () => {
    const dupError = Object.assign(new MongoServerError({ message: 'dup', code: 11000 }), { code: 11000 });
    mocked.insertAppeal.mockRejectedValue(dupError);
    await expect(submitDisqualificationAppeal(student, String(attemptId), 'A janela perdeu foco por notificação do sistema operacional.'))
      .rejects.toThrow('já foi contestada');
  });
});
