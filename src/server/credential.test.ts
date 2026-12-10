import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MongoServerError, ObjectId } from 'mongodb';
import type { AttemptDoc, CredentialDoc } from './db';
import type { Session } from './session';
import { DEFAULT_POLICY } from '@/domain/scoring';
import { credentialIssueConfig, issueApprovedCredential, type CredentialIssueConfig } from './credential';

vi.mock('server-only', () => ({}));
const mocked = vi.hoisted(() => ({ getOwnAttempt: vi.fn(), findOne: vi.fn(), decision: vi.fn(), submission: vi.fn(), appeal: vi.fn(), insertOne: vi.fn(), db: vi.fn() }));
vi.mock('./learning', () => ({ getOwnAttempt: mocked.getOwnAttempt, PolicyError: class PolicyError extends Error {} }));
vi.mock('./db', () => {
  const cursor = (next: () => unknown) => ({ sort: () => ({ limit: () => ({ next }) }) });
  return { db: mocked.db, col: {
  credentials: () => ({ findOne: mocked.findOne, insertOne: mocked.insertOne }),
  decisions: () => ({ findOne: mocked.decision }),
  submissions: () => ({ find: () => cursor(mocked.submission) }),
  appeals: () => ({ find: () => cursor(mocked.appeal) }),
  } };
});

const userId = new ObjectId();
const attemptId = new ObjectId();
const session: Session = { userId, role: 'student', name: 'Teste' };
const attempt = { _id: attemptId, userId, trackId: 'data-engineer', state: 'awaiting_review', submittedAt: new Date() } as AttemptDoc;
const submissionId = new ObjectId();
const approvedDecision = { _id: new ObjectId(), attemptId, userId, submissionId,
  decision: { outcome: 'aprovar' }, score: { passed: true, policyStatus: 'approved', policyVersion: DEFAULT_POLICY.version } };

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
    mocked.decision.mockResolvedValue(approvedDecision);
    mocked.submission.mockResolvedValue({ _id: submissionId });
    mocked.appeal.mockResolvedValue(null);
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

  it('recusa ausência de decisão real e pessoa diferente', async () => {
    const config = await testConfig();
    mocked.decision.mockResolvedValueOnce(null);
    await expect(issueApprovedCredential(session, String(attemptId), config)).rejects.toThrow('aprovadas');
    mocked.getOwnAttempt.mockResolvedValueOnce({ ...attempt, userId: new ObjectId() });
    await expect(issueApprovedCredential(session, String(attemptId), config)).rejects.toThrow('titular');
    expect(mocked.insertOne).not.toHaveBeenCalled();
  });

  it('recusa emissão antes do envio final, mesmo com decisão aprovada', async () => {
    const config = await testConfig();
    mocked.getOwnAttempt.mockResolvedValueOnce({ ...attempt, state: 'in_progress' });
    await expect(issueApprovedCredential(session, String(attemptId), config)).rejects.toThrow('entrega final');
    mocked.getOwnAttempt.mockResolvedValueOnce({ ...attempt, submittedAt: undefined });
    await expect(issueApprovedCredential(session, String(attemptId), config)).rejects.toThrow('entrega final');
    for (const state of ['infra_failure', 'failed'] as const) {
      mocked.getOwnAttempt.mockResolvedValueOnce({ ...attempt, state });
      await expect(issueApprovedCredential(session, String(attemptId), config)).rejects.toThrow('entrega final');
    }
    expect(mocked.insertOne).not.toHaveBeenCalled();
  });

  it('recusa nota reprovada, política antiga, entrega trocada e contestação pendente', async () => {
    const config = await testConfig();
    mocked.decision.mockResolvedValueOnce({ ...approvedDecision, decision: { outcome: 'reprovar' } });
    await expect(issueApprovedCredential(session, String(attemptId), config)).rejects.toThrow('aprovadas');
    for (const score of [{ ...approvedDecision.score, passed: false },
      { ...approvedDecision.score, policyVersion: 'antiga' },
      { ...approvedDecision.score, policyStatus: 'proposal' }]) {
      mocked.decision.mockResolvedValueOnce({ ...approvedDecision, score });
      await expect(issueApprovedCredential(session, String(attemptId), config)).rejects.toThrow('aprovadas');
    }
    mocked.submission.mockResolvedValueOnce({ _id: new ObjectId() });
    await expect(issueApprovedCredential(session, String(attemptId), config)).rejects.toThrow('aprovadas');
    mocked.appeal.mockResolvedValueOnce({ _id: new ObjectId() });
    await expect(issueApprovedCredential(session, String(attemptId), config)).rejects.toThrow('aprovadas');
    mocked.appeal.mockResolvedValueOnce({ _id: new ObjectId(), review: { outcome: 'reprovar' } });
    await expect(issueApprovedCredential(session, String(attemptId), config)).rejects.toThrow('aprovadas');
    expect(mocked.insertOne).not.toHaveBeenCalled();
  });

  it('aceita revisão humana que aprova decisão originalmente reprovada com nota suficiente', async () => {
    const config = await testConfig();
    mocked.decision.mockResolvedValue({ ...approvedDecision, decision: { outcome: 'reprovar' } });
    mocked.appeal.mockResolvedValue({ _id: new ObjectId(), review: { outcome: 'aprovar' } });
    let saved: CredentialDoc | undefined;
    mocked.insertOne.mockImplementation(async (record: CredentialDoc) => { saved = record; return { insertedId: record._id }; });
    mocked.findOne.mockImplementation(async () => saved ?? null);
    await expect(issueApprovedCredential(session, String(attemptId), config)).resolves.toMatchObject({ status: 'active' });
    expect(mocked.insertOne).toHaveBeenCalledOnce();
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
