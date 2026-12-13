import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import type { Session } from './session';
import { decideAttempt } from './decision';

vi.mock('server-only', () => ({}));
const mocked = vi.hoisted(() => ({ db: vi.fn(), getOwnAttempt: vi.fn(), findDecision: vi.fn(), issue: vi.fn() }));
vi.mock('./credential', () => ({ issueCredentialAutomatically: mocked.issue }));
vi.mock('./front-b-attempt-context', () => ({ getFrontBAttemptContext: vi.fn() }));
vi.mock('./learning', () => ({ getOwnAttempt: mocked.getOwnAttempt, PolicyError: class PolicyError extends Error {} }));
vi.mock('./db', () => ({ db: mocked.db, col: { decisions: () => ({ findOne: mocked.findDecision }) } }));

const userId = new ObjectId();
const attemptId = new ObjectId();
const session: Session = { userId, role: 'student', name: 'Aluno' };
const decision = (outcome: string, passed: boolean) =>
  ({ _id: new ObjectId(), attemptId, userId, decision: { outcome }, score: { passed } });

describe('emissão automática a partir da decisão', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.db.mockResolvedValue({});
    mocked.getOwnAttempt.mockResolvedValue({ _id: attemptId, userId, state: 'submitted', submittedAt: new Date() });
  });

  it('decisão aprovada com nota suficiente dispara a emissão', async () => {
    const approved = decision('aprovar', true);
    mocked.findDecision.mockResolvedValue(approved);
    await expect(decideAttempt(session, String(attemptId))).resolves.toBe(approved);
    expect(mocked.issue).toHaveBeenCalledWith(attemptId);
  });

  it('reprovação, anulação ou nota insuficiente não emitem', async () => {
    for (const record of [decision('reprovar', false), decision('anular', true), decision('aprovar', false)]) {
      mocked.findDecision.mockResolvedValueOnce(record);
      await decideAttempt(session, String(attemptId));
    }
    expect(mocked.issue).not.toHaveBeenCalled();
  });
});
