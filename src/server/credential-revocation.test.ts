import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import type { CredentialDoc } from './db';
import type { Session } from './session';
import { revokeCredential } from './credential-revocation';

vi.mock('server-only', () => ({}));
const mocked = vi.hoisted(() => ({ db: vi.fn(), findUser: vi.fn(), findCredential: vi.fn(), updateOne: vi.fn() }));
vi.mock('./db', () => ({ db: mocked.db, col: {
  users: () => ({ findOne: mocked.findUser }),
  credentials: () => ({ findOne: mocked.findCredential, updateOne: mocked.updateOne }),
} }));

const adminId = new ObjectId();
const credentialId = new ObjectId();
const session: Session = { userId: adminId, role: 'admin', name: 'Admin' };
const signed = { id: 'https://example.test/credentials/1', proof: { proofValue: 'z-assinatura' } } as unknown as CredentialDoc['credential'];
const publicKey = { id: 'https://example.test/keys/1', publicKeyMultibase: 'z-chave' } as CredentialDoc['publicKey'];
const active = { _id: credentialId, status: 'active', credential: signed, publicKey } as CredentialDoc;

describe('revogação local de credencial', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.db.mockResolvedValue({});
    mocked.findUser.mockResolvedValue({ role: 'admin' });
    mocked.findCredential.mockResolvedValue(active);
  });

  it('recusa aluno e papel de admin desatualizado no cookie', async () => {
    mocked.findUser.mockResolvedValue({ role: 'student' });
    await expect(revokeCredential(session, String(credentialId), 'Fraude comprovada na revisão.')).rejects.toThrow('administradores');
    await expect(revokeCredential({ ...session, role: 'student' }, String(credentialId), 'Fraude comprovada na revisão.')).rejects.toThrow('administradores');
    expect(mocked.updateOne).not.toHaveBeenCalled();
    expect(mocked.findCredential).not.toHaveBeenCalled();
  });

  it('exige motivo e identificador válido antes de alterar', async () => {
    await expect(revokeCredential(session, String(credentialId), '  ')).rejects.toThrow('motivo');
    await expect(revokeCredential(session, 'invalido', 'Fraude comprovada na revisão.')).rejects.toThrow();
    expect(mocked.updateOne).not.toHaveBeenCalled();
  });

  it('registra a primeira revogação, preserva assinatura e chave e não reescreve auditoria', async () => {
    let saved = active;
    mocked.updateOne.mockImplementation(async (filter, update) => {
      if (saved.status !== 'active' || !filter._id.equals(credentialId) || filter.status !== 'active') return { matchedCount: 0 };
      saved = { ...saved, ...update.$set };
      return { matchedCount: 1 };
    });
    mocked.findCredential.mockImplementation(async () => saved);

    const first = await revokeCredential(session, String(credentialId), '  Fraude comprovada na revisão.  ');
    expect(first.status).toBe('revoked');
    expect(first.revokedAt).toBeInstanceOf(Date);
    expect(first.revokedBy).toEqual(adminId);
    expect(first.revocationReason).toBe('Fraude comprovada na revisão.');
    expect(first.credential).toBe(signed);
    expect(first.publicKey).toBe(publicKey);

    const second = await revokeCredential(session, String(credentialId), 'Outro motivo de revogação.');
    expect(second).toEqual(first);
    expect(second.revokedAt).toBe(first.revokedAt);
    expect(second.revocationReason).toBe(first.revocationReason);
    expect(mocked.updateOne).toHaveBeenCalledTimes(2);
    expect(mocked.updateOne.mock.calls[0][1]).toEqual({ $set: {
      status: 'revoked', revokedAt: expect.any(Date), revokedBy: adminId, revocationReason: 'Fraude comprovada na revisão.',
    } });
  });

  it('não declara revogação de credencial inexistente', async () => {
    mocked.findCredential.mockResolvedValue(null);
    await expect(revokeCredential(session, String(credentialId), 'Fraude comprovada na revisão.')).rejects.toThrow();
  });
});
