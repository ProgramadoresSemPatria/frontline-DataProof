import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import { SignJWT } from 'jose';

vi.mock('server-only', () => ({}));

const mocked = vi.hoisted(() => ({
  cookieGet: vi.fn(),
  cookieSet: vi.fn(),
  cookieDelete: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
  findUser: vi.fn(),
  db: vi.fn(),
}));

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: mocked.cookieGet,
    set: mocked.cookieSet,
    delete: mocked.cookieDelete,
  }),
}));
vi.mock('next/navigation', () => ({ redirect: mocked.redirect }));
vi.mock('./env', () => ({ env: () => ({ SESSION_SECRET: 'segredo-de-sessao-com-32-caracteres!' }) }));
vi.mock('./db', () => ({
  db: mocked.db,
  col: { users: () => ({ findOne: mocked.findUser }) },
}));

import {
  endSession,
  getSession,
  hashPassword,
  isCurrentAdmin,
  requireAdmin,
  requireUser,
  startSession,
  verifyPassword,
} from './session';

describe('autenticação e sessão do servidor', () => {
  const userId = new ObjectId();

  beforeEach(() => {
    vi.clearAllMocks();
    mocked.db.mockResolvedValue({});
  });

  it('gera hash de senha e verifica corretamente', { timeout: 15_000 }, async () => {
    const hash = await hashPassword('senha-forte');
    expect(await verifyPassword('senha-forte', hash)).toBe(true);
    expect(await verifyPassword('errada', hash)).toBe(false);
  });

  it('cria cookie de sessão, lê sessão válida (student/admin) e encerra sessão', async () => {
    await startSession({ userId, role: 'admin', name: 'Admin' });
    expect(mocked.cookieSet).toHaveBeenCalledTimes(1);
    const [, token] = mocked.cookieSet.mock.calls[0] as [string, string];

    mocked.cookieGet.mockReturnValueOnce({ value: token });
    expect(await getSession()).toEqual({ userId, role: 'admin', name: 'Admin' });

    await startSession({ userId, role: 'student', name: 'Aluno' });
    const [, studentToken] = mocked.cookieSet.mock.calls[1] as [string, string];
    mocked.cookieGet.mockReturnValueOnce({ value: studentToken });
    expect(await getSession()).toEqual({ userId, role: 'student', name: 'Aluno' });

    await endSession();
    expect(mocked.cookieDelete).toHaveBeenCalledWith('dp_session');
  });

  it('retorna null para cookie ausente, sub inválido, token adulterado e propaga erro não-JOSE', async () => {
    mocked.cookieGet.mockReturnValueOnce(undefined);
    expect(await getSession()).toBeNull();

    // Token válido mas sem sub válido
    const secret = new TextEncoder().encode('segredo-de-sessao-com-32-caracteres!');
    const badSubToken = await new SignJWT({ role: 'student' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('nao-e-objectid')
      .sign(secret);
    mocked.cookieGet.mockReturnValueOnce({ value: badSubToken });
    expect(await getSession()).toBeNull();

    // Token válido sem campo name -> string vazia
    const noNameToken = await new SignJWT({ role: 'student' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId.toHexString())
      .sign(secret);
    mocked.cookieGet.mockReturnValueOnce({ value: noNameToken });
    expect(await getSession()).toEqual({ userId, role: 'student', name: '' });

    // Token inválido (JOSEError)
    mocked.cookieGet.mockReturnValueOnce({ value: 'token-corrompido' });
    expect(await getSession()).toBeNull();

    // Erro não-JOSE dentro do try deve propagar
    const origIsValid = ObjectId.isValid;
    vi.spyOn(ObjectId, 'isValid').mockImplementationOnce(() => {
      throw new Error('erro interno');
    });
    mocked.cookieGet.mockReturnValueOnce({ value: noNameToken });
    await expect(getSession()).rejects.toThrow('erro interno');
    ObjectId.isValid = origIsValid;
  });

  it('requireUser e requireAdmin redirecionam quando sem sessão ou sem papel admin no banco', async () => {
    mocked.cookieGet.mockReturnValueOnce(undefined);
    await expect(requireUser()).rejects.toThrow('REDIRECT:/entrar');

    await startSession({ userId, role: 'student', name: 'Aluno' });
    const [, token] = mocked.cookieSet.mock.calls[0] as [string, string];

    mocked.cookieGet.mockReturnValueOnce({ value: token });
    expect(await requireUser()).toEqual({ userId, role: 'student', name: 'Aluno' });

    mocked.findUser.mockResolvedValueOnce(null);
    expect(await isCurrentAdmin({ userId, role: 'student', name: 'Aluno' }, {} as never)).toBe(false);

    mocked.cookieGet.mockReturnValueOnce({ value: token });
    mocked.findUser.mockResolvedValueOnce(null);
    await expect(requireAdmin()).rejects.toThrow('REDIRECT:/trilhas');

    mocked.cookieGet.mockReturnValueOnce({ value: token });
    mocked.findUser.mockResolvedValueOnce({ _id: userId });
    expect(await requireAdmin()).toEqual({ userId, role: 'admin', name: 'Aluno' });
  });
});
