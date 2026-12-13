import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import { reviewAppeal } from './appeals';

vi.mock('server-only', () => ({}));
const mocked = vi.hoisted(() => ({ db: vi.fn(), isCurrentAdmin: vi.fn(), findAppeal: vi.fn(), findDecision: vi.fn(), updateAppeal: vi.fn(), issue: vi.fn() }));
vi.mock('./credential', () => ({ issueCredentialAutomatically: mocked.issue }));
vi.mock('./session', () => ({ isCurrentAdmin: mocked.isCurrentAdmin }));
vi.mock('./db', () => ({ db: mocked.db, col: {
  appeals: () => ({ findOne: mocked.findAppeal, updateOne: mocked.updateAppeal }),
  decisions: () => ({ findOne: mocked.findDecision }),
} }));

const admin = { userId: new ObjectId(), role: 'admin' as const, name: 'Admin' };
const appealId = new ObjectId();
const attemptId = new ObjectId();
const decisionId = new ObjectId();
const reason = 'Revisei as evidências e a nota da tentativa.';

describe('revisão humana de contestação', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.db.mockResolvedValue({});
    mocked.isCurrentAdmin.mockResolvedValue(true);
    mocked.findAppeal.mockResolvedValue({ _id: appealId, decisionId, attemptId, kind: undefined });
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

  it('ex-admin não revisa contestação apesar do papel no cookie', async () => {
    mocked.isCurrentAdmin.mockResolvedValue(false);
    await expect(reviewAppeal(admin, String(appealId), { outcome: 'reprovar', reason }))
      .rejects.toThrow('Acesso restrito');
    expect(mocked.findAppeal).not.toHaveBeenCalled();
  });
});
