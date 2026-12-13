import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import { buildBadge } from '@/domain/credential';
import type { CredentialDoc } from './db';
import { signBadge, type SerializedSigningKey } from './credential-crypto';
import { publicIssuerId, publicIssuerKeys, verifyStoredCredential } from './credential-verification';

vi.mock('server-only', () => ({}));
const mocked = vi.hoisted(() => ({ db: vi.fn(), findOne: vi.fn(), find: vi.fn() }));
vi.mock('./db', () => ({ db: mocked.db, col: { credentials: () => ({ findOne: mocked.findOne, find: mocked.find }) } }));

const origin = 'https://example.test';
const issuer = `${origin}/issuers/dataproof`;
const originalBase = process.env.CREDENTIAL_BASE_URL;

async function record(validFrom = '2026-01-01T00:00:00Z'): Promise<CredentialDoc> {
  // @ts-expect-error A biblioteca não publica tipos TypeScript.
  const multikey = await import('@digitalbazaar/ed25519-multikey');
  const generated = await multikey.generate({ controller: issuer });
  const key = await generated.export({ publicKey: true, secretKey: true }) as SerializedSigningKey;
  const id = new ObjectId();
  const badge = buildBadge({ id: `${origin}/credentials/${id}`, issuerId: issuer, issuerName: 'DataProof',
    subjectId: 'urn:uuid:11111111-1111-4111-8111-111111111111', achievementId: `${origin}/achievements/data-engineer`,
    achievementName: 'Data Engineer', description: 'Certificação prática', criteria: 'Prova aprovada',
    validFrom });
  const { signed, publicKey } = await signBadge(badge, key);
  return { _id: id, attemptId: new ObjectId(), userId: new ObjectId(), credential: signed, publicKey,
    policyVersion: '1', status: 'active', createdAt: new Date() };
}

describe('verificação pública de credencial', () => {
  beforeEach(() => { vi.clearAllMocks(); process.env.CREDENTIAL_BASE_URL = origin; mocked.db.mockResolvedValue({}); });
  afterEach(() => { if (originalBase === undefined) delete process.env.CREDENTIAL_BASE_URL;
    else process.env.CREDENTIAL_BASE_URL = originalBase; });

  it('aceita original, recusa adulteração e não revela conteúdo inválido', async () => {
    const stored = await record();
    mocked.findOne.mockResolvedValue(stored);
    expect((await verifyStoredCredential(String(stored._id))).status).toBe('valid');
    const tampered = structuredClone(stored);
    tampered.credential.credentialSubject.achievement.name = 'Outra trilha';
    mocked.findOne.mockResolvedValue(tampered);
    expect(await verifyStoredCredential(String(stored._id))).toEqual({ status: 'invalid' });
    mocked.findOne.mockResolvedValue({ ...stored, publicKey: { ...stored.publicKey, controller: 'https://evil.test' } });
    expect((await verifyStoredCredential(String(stored._id))).status).toBe('invalid');
  });

  it('consulta revogação atual e preserva verificação após rotação de chave', async () => {
    const old = await record();
    const newer = await record();
    mocked.findOne.mockResolvedValue({ ...old, status: 'revoked' });
    expect((await verifyStoredCredential(String(old._id))).status).toBe('revoked');
    mocked.find.mockReturnValue({ toArray: async () => [old, newer] });
    const keys = await publicIssuerKeys();
    expect(keys).toHaveLength(2);
    expect(keys.map((key) => key.id)).toContain(old.publicKey.id);
    expect(keys.map((key) => key.id)).toContain(newer.publicKey.id);
    expect(JSON.stringify(keys)).not.toContain('secretKeyMultibase');
    mocked.findOne.mockResolvedValue(old);
    expect((await verifyStoredCredential(String(old._id))).status).toBe('valid');
  });

  it('distingue inexistente e data futura', async () => {
    expect((await verifyStoredCredential('invalido')).status).toBe('not_found');
    mocked.findOne.mockResolvedValue(null);
    expect((await verifyStoredCredential(String(new ObjectId()))).status).toBe('not_found');
    const future = await record('2999-01-01T00:00:00Z');
    mocked.findOne.mockResolvedValue(future);
    expect((await verifyStoredCredential(String(future._id))).status).toBe('not_yet_valid');
  });

  it('responde inexistente sem configuração, mas falha fechado para credencial existente', async () => {
    delete process.env.CREDENTIAL_BASE_URL;
    mocked.findOne.mockResolvedValue(null);
    expect((await verifyStoredCredential(String(new ObjectId()))).status).toBe('not_found');
    const stored = await record();
    mocked.findOne.mockResolvedValue(stored);
    await expect(verifyStoredCredential(String(stored._id))).rejects.toThrow('não configurada');
  });

  it('valida origem HTTPS, datas inválidas/expiradas, prova quebrada, status inválido e publicIssuerId', async () => {
    expect(publicIssuerId()).toBe(`${origin}/issuers/dataproof`);

    process.env.CREDENTIAL_BASE_URL = 'http://example.test';
    expect(() => publicIssuerId()).toThrow('origem HTTPS');
    process.env.CREDENTIAL_BASE_URL = origin;

    const stored = await record();

    // Prova malformada que lança exceção dentro de verifyBadgeSignature
    const brokenProof = { ...stored, credential: structuredClone(stored.credential) };
    brokenProof.credential.proof.proofValue = 'invalido!!!';
    mocked.findOne.mockResolvedValueOnce(brokenProof);
    expect((await verifyStoredCredential(String(brokenProof._id))).status).toBe('invalid');

    // validFrom inválido (assinado com data inválida)
    const badValidFrom = await record('data-invalida');
    mocked.findOne.mockResolvedValueOnce(badValidFrom);
    expect((await verifyStoredCredential(String(badValidFrom._id))).status).toBe('invalid');

    // validUntil inválido, expirado e válido no futuro
    // @ts-expect-error A biblioteca não publica tipos TypeScript.
    const multikey = await import('@digitalbazaar/ed25519-multikey');
    const generated = await multikey.generate({ controller: issuer });
    const key = await generated.export({ publicKey: true, secretKey: true }) as SerializedSigningKey;
    const makeWithValidUntil = async (validUntil: unknown) => {
      const id = new ObjectId();
      const badge = {
        ...buildBadge({
          id: `${origin}/credentials/${id}`, issuerId: issuer, issuerName: 'DataProof',
          subjectId: 'urn:uuid:11111111-1111-4111-8111-111111111111', achievementId: `${origin}/achievements/data-engineer`,
          achievementName: 'Data Engineer', description: 'Certificação prática', criteria: 'Prova aprovada',
          validFrom: '2026-01-01T00:00:00Z',
        }),
        validUntil,
      };
      const { signed, publicKey } = await signBadge(badge as never, key);
      return { _id: id, attemptId: new ObjectId(), userId: new ObjectId(), credential: signed, publicKey,
        policyVersion: '1', status: 'active' as const, createdAt: new Date() };
    };

    const badUntil = await makeWithValidUntil('data-invalida');
    mocked.findOne.mockResolvedValueOnce(badUntil);
    expect((await verifyStoredCredential(String(badUntil._id))).status).toBe('invalid');

    const expired = await makeWithValidUntil('2020-01-01T00:00:00Z');
    mocked.findOne.mockResolvedValueOnce(expired);
    expect((await verifyStoredCredential(String(expired._id))).status).toBe('expired');

    const futureUntil = await makeWithValidUntil('2999-01-01T00:00:00Z');
    mocked.findOne.mockResolvedValueOnce(futureUntil);
    expect((await verifyStoredCredential(String(futureUntil._id))).status).toBe('valid');

    // Status fora de active/revoked
    mocked.findOne.mockResolvedValueOnce({ ...stored, status: 'unknown' as never });
    expect((await verifyStoredCredential(String(stored._id))).status).toBe('invalid');

    // publicIssuerKeys ignora chaves de outro controller
    mocked.find.mockReturnValueOnce({ toArray: async () => [{ publicKey: { ...stored.publicKey, controller: 'https://outro.test' } }] });
    expect(await publicIssuerKeys()).toEqual([]);
  });
});
