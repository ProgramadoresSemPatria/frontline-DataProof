import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MongoServerError, ObjectId } from 'mongodb';
import type { AttemptDoc, CredentialDoc } from './db';
import type { Session } from './session';
import { credentialIssueConfig, issueApprovedCredential, type CredentialIssueConfig } from './credential';

vi.mock('server-only', () => ({}));
const mocked = vi.hoisted(() => ({ getOwnAttempt: vi.fn(), findOne: vi.fn(), insertOne: vi.fn(), db: vi.fn() }));
vi.mock('./learning', () => ({ getOwnAttempt: mocked.getOwnAttempt, PolicyError: class PolicyError extends Error {} }));
vi.mock('./db', () => ({ db: mocked.db, col: { credentials: () => ({ findOne: mocked.findOne, insertOne: mocked.insertOne }) } }));

const userId = new ObjectId();
const attemptId = new ObjectId();
const session: Session = { userId, role: 'student', name: 'Teste' };
const attempt = { _id: attemptId, userId, trackId: 'data-engineer', state: 'approved' } as AttemptDoc;

async function testConfig(): Promise<CredentialIssueConfig> {
  // @ts-expect-error A biblioteca não publica tipos TypeScript.
  const Ed25519Multikey = await import('@digitalbazaar/ed25519-multikey');
  const issuerId = 'https://example.test/issuers/dataproof';
  const key = await Ed25519Multikey.generate({ controller: issuerId });
  return { baseUrl: 'https://example.test', issuerName: 'DataProof', signingKey: await key.export({ publicKey: true, secretKey: true }) };
}

describe('emissão interna de credencial', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.getOwnAttempt.mockResolvedValue(attempt);
    mocked.db.mockResolvedValue({});
    mocked.findOne.mockResolvedValue(null);
  });

  it('falha fechada sem configuração', () => {
    const previous = [process.env.CREDENTIAL_BASE_URL, process.env.CREDENTIAL_ISSUER_NAME, process.env.CREDENTIAL_SIGNING_KEY_JSON];
    delete process.env.CREDENTIAL_BASE_URL;
    delete process.env.CREDENTIAL_ISSUER_NAME;
    delete process.env.CREDENTIAL_SIGNING_KEY_JSON;
    try { expect(() => credentialIssueConfig()).toThrow('não configurada'); }
    finally {
      [process.env.CREDENTIAL_BASE_URL, process.env.CREDENTIAL_ISSUER_NAME, process.env.CREDENTIAL_SIGNING_KEY_JSON] = previous;
    }
  });

  it('recusa tentativa sem aprovação e pessoa diferente', async () => {
    const config = await testConfig();
    mocked.getOwnAttempt.mockResolvedValueOnce({ ...attempt, state: 'awaiting_review' });
    await expect(issueApprovedCredential(session, String(attemptId), config)).rejects.toThrow('aprovadas');
    mocked.getOwnAttempt.mockResolvedValueOnce({ ...attempt, userId: new ObjectId() });
    await expect(issueApprovedCredential(session, String(attemptId), config)).rejects.toThrow('titular');
    expect(mocked.insertOne).not.toHaveBeenCalled();
  });

  it('emite uma só credencial sob duas chamadas concorrentes', async () => {
    const config = await testConfig();
    let saved: CredentialDoc | undefined;
    mocked.findOne.mockImplementation(async () => saved ?? null);
    mocked.insertOne.mockImplementation(async (record: CredentialDoc) => {
      await Promise.resolve();
      if (saved) throw new MongoServerError({ message: 'duplicate key', code: 11000 });
      saved = record;
      return { insertedId: record._id };
    });
    const [first, second] = await Promise.all([
      issueApprovedCredential(session, String(attemptId), config),
      issueApprovedCredential(session, String(attemptId), config),
    ]);
    expect(first).toBe(second);
    expect(saved?.credential.id).toBe(first.credential.id);
    expect(first.credential.credentialSubject.id).toMatch(/^urn:uuid:/);
    expect(JSON.stringify(first.credential)).not.toContain(session.name);
    expect(JSON.stringify(first)).not.toContain('secretKeyMultibase');
    expect(mocked.insertOne).toHaveBeenCalledTimes(2);
  });
});
