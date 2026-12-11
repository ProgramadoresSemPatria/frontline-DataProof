import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import { getOwnAttempt, NotFoundError } from './learning';

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ cookies: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
const mocked = vi.hoisted(() => ({ db: vi.fn(), findUser: vi.fn(), findAttempt: vi.fn() }));
vi.mock('./db', () => ({ db: mocked.db, col: {
  users: () => ({ findOne: mocked.findUser }),
  attempts: () => ({ findOne: mocked.findAttempt }),
} }));
vi.mock('./data-engineer-exam', () => ({ generatePrivateDataEngineerExam: vi.fn() }));

const userId = new ObjectId();
const attemptId = new ObjectId();
const foreignAttempt = { _id: attemptId, userId: new ObjectId() };
const staleAdmin = { userId, role: 'admin' as const, name: 'Ex-admin' };

describe('acesso a tentativa após mudança de papel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.db.mockResolvedValue({});
    mocked.findAttempt.mockImplementation(async (filter: { userId?: ObjectId }) => filter.userId ? null : foreignAttempt);
  });

  it('ex-admin com cookie antigo não acessa tentativa alheia', async () => {
    mocked.findUser.mockResolvedValue(null);
    await expect(getOwnAttempt(staleAdmin, String(attemptId))).rejects.toBeInstanceOf(NotFoundError);
    expect(mocked.findUser).toHaveBeenCalledWith({ _id: userId, role: 'admin' }, { projection: { _id: 1 } });
    expect(mocked.findAttempt).toHaveBeenCalledWith({ _id: attemptId, userId });
  });

  it('admin atual acessa tentativa alheia', async () => {
    mocked.findUser.mockResolvedValue({ _id: userId });
    await expect(getOwnAttempt(staleAdmin, String(attemptId))).resolves.toBe(foreignAttempt);
    expect(mocked.findAttempt).toHaveBeenCalledWith({ _id: attemptId });
  });
});
