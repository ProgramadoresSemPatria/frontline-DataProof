import { describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import type { AttemptDoc } from './db';
import type { Session } from './session';
import { submitCandidateAnswers } from './exam-submission';

vi.mock('server-only', () => ({}));
const mocked = vi.hoisted(() => ({ getOwnAttempt: vi.fn(), db: vi.fn(), PolicyError: class PolicyError extends Error {} }));
vi.mock('./learning', () => ({ getOwnAttempt: mocked.getOwnAttempt, PolicyError: mocked.PolicyError, NotFoundError: class NotFoundError extends Error {} }));
vi.mock('./db', () => ({ db: mocked.db, col: { attempts: () => ({ updateOne: vi.fn() }) } }));
vi.mock('./data-engineer-exam', () => ({ ensureDataEngineerExam: vi.fn() }));
vi.mock('./profile-exam', () => ({ ensurePrivateProfileExam: vi.fn() }));

const userId = new ObjectId();
const attemptId = new ObjectId();
const session: Session = { userId, role: 'student', name: 'Candidata' };
const disqualifiedAttempt = {
  _id: attemptId, userId, trackId: 'data-engineer', trackVersion: 1, state: 'disqualified', active: false,
  createdAt: new Date(), updatedAt: new Date(),
} as AttemptDoc;

describe('envio de prova após desclassificação I1', () => {
  it('recusa envio mesmo que o cliente tente submeter depois da troca de aba', async () => {
    mocked.getOwnAttempt.mockResolvedValue(disqualifiedAttempt);

    await expect(submitCandidateAnswers(session, attemptId.toHexString(), [])).rejects.toBeInstanceOf(mocked.PolicyError);
  });
});
