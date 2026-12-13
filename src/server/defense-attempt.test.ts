import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import type { AttemptDoc } from './db';
import type { Session } from './session';

vi.mock('server-only', () => ({}));

const mocked = vi.hoisted(() => ({
  db: vi.fn(),
  getOwnAttempt: vi.fn(),
  updateOne: vi.fn(),
  PolicyError: class PolicyError extends Error {},
}));

vi.mock('./db', () => ({ db: mocked.db, col: { attempts: () => ({ updateOne: mocked.updateOne }) } }));
vi.mock('./learning', () => ({ getOwnAttempt: mocked.getOwnAttempt, PolicyError: mocked.PolicyError }));

import { acceptDefenseConsent, getOwnDefenseAttempt } from './defense-attempt';

const userId = new ObjectId();
const attemptId = new ObjectId();
const session: Session = { userId, role: 'student', name: 'Aluna' };

const base = (overrides: Partial<AttemptDoc> = {}): AttemptDoc => ({
  _id: attemptId, userId, trackId: 'data-engineer', trackVersion: 1,
  state: 'submitted', active: false, submittedAt: new Date(),
  createdAt: new Date(), updatedAt: new Date(),
  ...overrides,
});

describe('validação e consentimento da tentativa de defesa', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.db.mockResolvedValue({});
    mocked.getOwnAttempt.mockResolvedValue(base());
    mocked.updateOne.mockResolvedValue({ matchedCount: 1 });
  });

  it('retorna tentativa enviada dos três perfis e recusa dono/trilha/estado inválidos', async () => {
    for (const trackId of ['data-engineer', 'full-stack', 'ai-engineer'] as const) {
      mocked.getOwnAttempt.mockResolvedValueOnce(base({ trackId }));
      expect((await getOwnDefenseAttempt(session, attemptId.toHexString()))._id).toEqual(attemptId);
    }

    mocked.getOwnAttempt.mockResolvedValueOnce(base({ userId: new ObjectId() }));
    await expect(getOwnDefenseAttempt(session, attemptId.toHexString())).rejects.toThrow(/própria defesa/);

    mocked.getOwnAttempt.mockResolvedValueOnce(base({ trackId: 'inexistente' as AttemptDoc['trackId'] }));
    await expect(getOwnDefenseAttempt(session, attemptId.toHexString())).rejects.toThrow(/indisponível nesta trilha/);

    mocked.getOwnAttempt.mockResolvedValueOnce(base({ state: 'in_progress', submittedAt: undefined }));
    await expect(getOwnDefenseAttempt(session, attemptId.toHexString())).rejects.toThrow(/Envie a prova final/);
  });

  it('persiste aceite do termo e falha se a entrevista não estiver mais disponível', async () => {
    await acceptDefenseConsent(session, attemptId.toHexString());
    expect(mocked.updateOne).toHaveBeenCalledTimes(1);

    mocked.updateOne.mockResolvedValueOnce({ matchedCount: 0 });
    await expect(acceptDefenseConsent(session, attemptId.toHexString())).rejects.toThrow(/não está mais disponível/);
  });
});
