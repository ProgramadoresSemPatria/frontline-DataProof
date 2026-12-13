import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import type { AttemptDoc } from './db';

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ cookies: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
const mocked = vi.hoisted(() => ({
  db: vi.fn(),
  findUser: vi.fn(),
  findAttempt: vi.fn(),
  findAttempts: vi.fn(),
  insertAttempt: vi.fn(),
  requireAdmin: vi.fn(),
  ensureAttemptExam: vi.fn(),
  generatePrivateDataEngineerExam: vi.fn(),
  generatePrivateExam: vi.fn(),
}));
vi.mock('./db', () => ({
  db: mocked.db,
  col: {
    users: () => ({ findOne: mocked.findUser }),
    attempts: () => ({
      findOne: mocked.findAttempt,
      find: mocked.findAttempts,
      insertOne: mocked.insertAttempt,
    }),
  },
}));
vi.mock('./session', async (orig) => {
  const actual = await orig<typeof import('./session')>();
  return { ...actual, requireAdmin: mocked.requireAdmin };
});
vi.mock('./data-engineer-exam', () => ({
  ensureAttemptExam: mocked.ensureAttemptExam,
  generatePrivateDataEngineerExam: mocked.generatePrivateDataEngineerExam,
  generatePrivateExam: mocked.generatePrivateExam,
}));

import {
  attemptSummary,
  getOwnAttempt,
  listOwnAttempts,
  listRecentAttemptsForAdmin,
  NotFoundError,
  PolicyError,
  startAttempt,
  toId,
} from './learning';

const userId = new ObjectId();
const attemptId = new ObjectId();
const foreignAttempt = { _id: attemptId, userId: new ObjectId() };
const staleAdmin = { userId, role: 'admin' as const, name: 'Ex-admin' };
const student = { userId, role: 'student' as const, name: 'Aluna' };

describe('acesso a tentativa e gestão de trilhas', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.db.mockResolvedValue({});
    mocked.findAttempt.mockImplementation(async (filter: { userId?: ObjectId }) => filter.userId ? null : foreignAttempt);
    mocked.generatePrivateDataEngineerExam.mockResolvedValue({ schemaVersion: 1, profile: 'data-engineer', questionBankVersion: 'v1', questions: [] });
    mocked.generatePrivateExam.mockResolvedValue({ schemaVersion: 1, profile: 'full-stack', questionBankVersion: 'v1', questions: [] });
    mocked.ensureAttemptExam.mockResolvedValue({});
  });

  it('ex-admin com cookie antigo não acessa tentativa alheia e ID inválido falha', async () => {
    expect(toId('invalido')).toBeNull();
    await expect(getOwnAttempt(staleAdmin, 'invalido')).rejects.toBeInstanceOf(NotFoundError);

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

  it('lista tentativas próprias e recentes para admin e gera resumo da trilha', async () => {
    const ownList = [{ _id: attemptId }];
    mocked.findAttempts.mockReturnValueOnce({ sort: () => ({ toArray: async () => ownList }) });
    expect(await listOwnAttempts(student)).toBe(ownList);

    mocked.requireAdmin.mockResolvedValueOnce(staleAdmin);
    mocked.findAttempts.mockReturnValueOnce({ sort: () => ({ limit: () => ({ toArray: async () => ownList }) }) });
    expect(await listRecentAttemptsForAdmin()).toBe(ownList);

    const summary = await attemptSummary({ trackId: 'data-engineer' } as AttemptDoc);
    expect(summary.track.id).toBe('data-engineer');
    expect(summary.blocks.length).toBeGreaterThan(0);
  });

  it('abre nova tentativa, reaproveita existente e trata corrida no insertOne', async () => {
    await expect(startAttempt(student, 'inexistente' as never)).rejects.toBeInstanceOf(PolicyError);

    // Existente sem privateExam -> chama ensureAttemptExam
    const existingNoExam = { _id: new ObjectId(), privateExam: undefined };
    mocked.findAttempt.mockResolvedValueOnce(existingNoExam);
    expect(await startAttempt(student, 'data-engineer')).toBe(existingNoExam._id);
    expect(mocked.ensureAttemptExam).toHaveBeenCalledWith(existingNoExam);

    // Existente com privateExam -> não chama ensureAttemptExam
    const existingWithExam = { _id: new ObjectId(), privateExam: { questions: [] } };
    mocked.findAttempt.mockResolvedValueOnce(existingWithExam);
    expect(await startAttempt(student, 'data-engineer')).toBe(existingWithExam._id);
    expect(mocked.ensureAttemptExam).toHaveBeenCalledTimes(1);

    // Nova tentativa data-engineer
    const insertedId = new ObjectId();
    mocked.findAttempt.mockResolvedValueOnce(null);
    mocked.insertAttempt.mockResolvedValueOnce({ insertedId });
    expect(await startAttempt(student, 'data-engineer')).toBe(insertedId);
    expect(mocked.generatePrivateDataEngineerExam).toHaveBeenCalledTimes(1);

    // Nova tentativa full-stack
    mocked.findAttempt.mockResolvedValueOnce(null);
    mocked.insertAttempt.mockResolvedValueOnce({ insertedId });
    expect(await startAttempt(student, 'full-stack')).toBe(insertedId);
    expect(mocked.generatePrivateExam).toHaveBeenCalledWith(expect.any(String), 'full-stack');

    // Corrida: insertOne falha, mas findOne encontra tentativa existente (sem e com privateExam)
    const racedNoExam = { _id: new ObjectId(), privateExam: undefined };
    mocked.findAttempt.mockResolvedValueOnce(null).mockResolvedValueOnce(racedNoExam);
    mocked.insertAttempt.mockRejectedValueOnce(new Error('dup'));
    expect(await startAttempt(student, 'data-engineer')).toBe(racedNoExam._id);
    expect(mocked.ensureAttemptExam).toHaveBeenCalledWith(racedNoExam);

    const racedWithExam = { _id: new ObjectId(), privateExam: { questions: [] } };
    mocked.findAttempt.mockResolvedValueOnce(null).mockResolvedValueOnce(racedWithExam);
    mocked.insertAttempt.mockRejectedValueOnce(new Error('dup'));
    expect(await startAttempt(student, 'data-engineer')).toBe(racedWithExam._id);

    // Erro real no insertOne quando não existe tentativa ativa
    mocked.findAttempt.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    mocked.insertAttempt.mockRejectedValueOnce(new Error('falha fatal'));
    await expect(startAttempt(student, 'data-engineer')).rejects.toThrow('falha fatal');
  });
});
