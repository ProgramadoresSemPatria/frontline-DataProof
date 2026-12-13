import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MongoServerError, ObjectId } from 'mongodb';
import { DEFAULT_POLICY } from '@/domain/scoring';
import type { AttemptDoc, CredentialDoc } from './db';
import type { Session } from './session';
import { credentialIssueConfig, getOwnCredentialStatus, issueApprovedCredential, issueCredentialAutomatically, type CredentialIssueConfig } from './credential';

vi.mock('server-only', () => ({}));
const mocked = vi.hoisted(() => ({ getOwnAttempt: vi.fn(), findOne: vi.fn(), decision: vi.fn(), submission: vi.fn(), appeal: vi.fn(), insertOne: vi.fn(), findUser: vi.fn(), sendEmail: vi.fn(), counter: vi.fn(), db: vi.fn(), findAttempt: vi.fn() }));
vi.mock('./learning', () => ({ getOwnAttempt: mocked.getOwnAttempt, PolicyError: class PolicyError extends Error {} }));
vi.mock('./email', () => ({ sendCertificateEmail: mocked.sendEmail }));
vi.mock('./db', () => ({ db: mocked.db, col: {
  attempts: () => ({ findOne: mocked.findAttempt }),
  credentials: () => ({ findOne: mocked.findOne, insertOne: mocked.insertOne }),
  decisions: () => ({ findOne: mocked.decision }),
  submissions: () => ({ find: () => ({ sort: () => ({ limit: () => ({ next: mocked.submission }) }) }) }),
  appeals: () => ({ findOne: mocked.appeal }),
  users: () => ({ findOne: mocked.findUser }),
  statusListCounters: () => ({ findOneAndUpdate: mocked.counter }),
} }));

const userId = new ObjectId();
const attemptId = new ObjectId();
const session: Session = { userId, role: 'student', name: 'Teste' };
const attempt = { _id: attemptId, userId, trackId: 'data-engineer', state: 'submitted', submittedAt: new Date() } as AttemptDoc;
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
    vi.resetAllMocks();
    mocked.getOwnAttempt.mockResolvedValue(attempt);
    mocked.db.mockResolvedValue({});
    mocked.findOne.mockResolvedValue(null);
    mocked.decision.mockResolvedValue(approvedDecision);
    mocked.submission.mockResolvedValue({ _id: submissionId });
    mocked.appeal.mockResolvedValue(null);
    mocked.findUser.mockResolvedValue({ email: 'aluno@example.test', name: 'Aluno' });
    mocked.sendEmail.mockResolvedValue({ id: 'email-1' });
    mocked.counter.mockResolvedValue({ next: 0 });
    mocked.findAttempt.mockResolvedValue(attempt);
  });
  afterEach(() => vi.unstubAllEnvs());

  it('falha fechada sem configuração', () => {
    vi.stubEnv('CREDENTIAL_SIGNING_KEY_JSON', undefined);
    expect(() => credentialIssueConfig()).toThrow('não configurada');
  });

  it('exibe a ação só com configuração e preserva o link já emitido para o titular', async () => {
    vi.stubEnv('CREDENTIAL_SIGNING_KEY_JSON', undefined);
    await expect(getOwnCredentialStatus(session, String(attemptId))).resolves.toEqual({ status: 'unavailable' });
    const config = await testConfig();
    vi.stubEnv('CREDENTIAL_BASE_URL', config.baseUrl);
    vi.stubEnv('CREDENTIAL_ISSUER_NAME', config.issuerName);
    vi.stubEnv('CREDENTIAL_SIGNING_KEY_JSON', JSON.stringify(config.signingKey));
    await expect(getOwnCredentialStatus(session, String(attemptId))).resolves.toEqual({ status: 'eligible' });
    vi.stubEnv('CREDENTIAL_BASE_URL', 'https://outra-origem.example.test');
    await expect(getOwnCredentialStatus(session, String(attemptId))).resolves.toEqual({ status: 'unavailable' });
    const credentialId = new ObjectId();
    mocked.findOne.mockResolvedValue({ _id: credentialId, status: 'revoked' });
    await expect(getOwnCredentialStatus(session, String(attemptId))).resolves.toEqual({ status: 'issued', id: credentialId.toHexString() });
    mocked.getOwnAttempt.mockResolvedValueOnce({ ...attempt, userId: new ObjectId() });
    await expect(getOwnCredentialStatus(session, String(attemptId))).resolves.toEqual({ status: 'ineligible' });
    mocked.findOne.mockResolvedValueOnce(null);
    mocked.decision.mockResolvedValueOnce(null);
    await expect(getOwnCredentialStatus(session, String(attemptId))).resolves.toEqual({ status: 'ineligible' });
  });

  it('recusa tentativa sem aprovação e pessoa diferente', async () => {
    const config = await testConfig();
    mocked.decision.mockResolvedValueOnce(null);
    await expect(issueApprovedCredential(session, String(attemptId), config)).rejects.toThrow('aprovadas');
    mocked.getOwnAttempt.mockResolvedValueOnce({ ...attempt, userId: new ObjectId() });
    await expect(issueApprovedCredential(session, String(attemptId), config)).rejects.toThrow('titular');
    expect(mocked.insertOne).not.toHaveBeenCalled();
  });

  it('recusa tentativas sem envio ou estado elegível, mesmo com decisão aprovada', async () => {
    const config = await testConfig();
    mocked.getOwnAttempt.mockResolvedValueOnce({ ...attempt, submittedAt: undefined });
    await expect(issueApprovedCredential(session, String(attemptId), config)).rejects.toThrow('entrega final');
    for (const state of ['in_progress', 'infra_failure', 'failed', 'disqualified'] as const) {
      mocked.getOwnAttempt.mockResolvedValueOnce({ ...attempt, state });
      await expect(issueApprovedCredential(session, String(attemptId), config)).rejects.toThrow('entrega final');
    }
    expect(mocked.insertOne).not.toHaveBeenCalled();
  });

  it('recusa nota reprovada, política antiga, entrega trocada e contestação pendente', async () => {
    const config = await testConfig();
    const issue = () => issueApprovedCredential(session, String(attemptId), config);
    mocked.decision.mockResolvedValueOnce({ ...approvedDecision, decision: { outcome: 'reprovar' } });
    await expect(issue()).rejects.toThrow('aprovadas');
    mocked.decision.mockResolvedValueOnce({ ...approvedDecision, score: { ...approvedDecision.score, passed: false } });
    await expect(issue()).rejects.toThrow('aprovadas');
    mocked.decision.mockResolvedValueOnce({ ...approvedDecision, score: { ...approvedDecision.score, policyVersion: 'antiga' } });
    await expect(issue()).rejects.toThrow('aprovadas');
    mocked.submission.mockResolvedValueOnce({ _id: new ObjectId() });
    await expect(issue()).rejects.toThrow('aprovadas');
    mocked.appeal.mockResolvedValueOnce({ _id: new ObjectId() });
    await expect(issue()).rejects.toThrow('aprovadas');
    mocked.appeal.mockResolvedValueOnce({ review: { outcome: 'reprovar' } });
    await expect(issue()).rejects.toThrow('aprovadas');
    expect(mocked.insertOne).not.toHaveBeenCalled();
  });

  it('aceita revisão humana que aprova decisão anulada com nota suficiente', async () => {
    const config = await testConfig();
    mocked.decision.mockResolvedValue({ ...approvedDecision, decision: { outcome: 'anular' } });
    mocked.appeal.mockResolvedValue({ review: { outcome: 'aprovar' } });
    let saved: CredentialDoc | undefined;
    mocked.insertOne.mockImplementation(async (record: CredentialDoc) => { saved = record; });
    mocked.findOne.mockImplementation(async () => saved ?? null);
    await expect(issueApprovedCredential(session, String(attemptId), config)).resolves.toMatchObject({ status: 'active' });
    expect(mocked.insertOne).toHaveBeenCalledOnce();
  });

  it('reconfere a elegibilidade depois de preparar a assinatura', async () => {
    const config = await testConfig();
    mocked.appeal.mockResolvedValueOnce(null).mockResolvedValueOnce({ _id: new ObjectId() });
    await expect(issueApprovedCredential(session, String(attemptId), config)).rejects.toThrow('indisponível');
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

  it('envia o certificado só na primeira emissão e não bloqueia quando o provedor falha', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const config = await testConfig();
    let saved: CredentialDoc | undefined;
    mocked.findOne.mockImplementation(async () => saved ?? null);
    mocked.insertOne.mockImplementationOnce(async (record: CredentialDoc) => { saved = record; return { insertedId: record._id }; });

    const first = await issueApprovedCredential(session, String(attemptId), config);
    expect(mocked.sendEmail).toHaveBeenCalledOnce();
    expect(mocked.sendEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: 'aluno@example.test', credentialId: first._id.toHexString(), name: 'Aluno',
      achievementName: first.credential.credentialSubject.achievement.name,
    }));

    await issueApprovedCredential(session, String(attemptId), config);
    expect(mocked.sendEmail).toHaveBeenCalledOnce();

    saved = undefined;
    mocked.findOne.mockImplementation(async () => saved ?? null);
    mocked.insertOne.mockImplementationOnce(async (record: CredentialDoc) => { saved = record; return { insertedId: record._id }; });
    mocked.sendEmail.mockRejectedValueOnce(new Error('provedor fora'));
    await expect(issueApprovedCredential(session, String(attemptId), config)).resolves.toMatchObject({ status: 'active' });
    expect(mocked.sendEmail).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  describe('emissão automática', () => {
    async function stubConfig() {
      const config = await testConfig();
      vi.stubEnv('CREDENTIAL_BASE_URL', config.baseUrl);
      vi.stubEnv('CREDENTIAL_ISSUER_NAME', config.issuerName);
      vi.stubEnv('CREDENTIAL_SIGNING_KEY_JSON', JSON.stringify(config.signingKey));
    }

    it('emite sem sessão do aluno e avisa o titular por e-mail', async () => {
      await stubConfig();
      let saved: CredentialDoc | undefined;
      mocked.findOne.mockImplementation(async () => saved ?? null);
      mocked.insertOne.mockImplementation(async (record: CredentialDoc) => { saved = record; return { insertedId: record._id }; });
      const issued = await issueCredentialAutomatically(attemptId);
      expect(issued).toMatchObject({ status: 'active', attemptId, userId });
      expect(mocked.findUser).toHaveBeenCalledWith({ _id: userId }, expect.anything());
      expect(mocked.sendEmail).toHaveBeenCalledOnce();
      await expect(issueCredentialAutomatically(attemptId)).resolves.toBe(saved);
      expect(mocked.insertOne).toHaveBeenCalledOnce();
    });

    it('não emite sem decisão aprovada, com contestação pendente ou tentativa inexistente', async () => {
      await stubConfig();
      mocked.decision.mockResolvedValueOnce({ ...approvedDecision, decision: { outcome: 'reprovar' } });
      await expect(issueCredentialAutomatically(attemptId)).resolves.toBeNull();
      mocked.appeal.mockResolvedValueOnce({ _id: new ObjectId() });
      await expect(issueCredentialAutomatically(attemptId)).resolves.toBeNull();
      mocked.findAttempt.mockResolvedValueOnce(null);
      await expect(issueCredentialAutomatically(attemptId)).resolves.toBeNull();
      expect(mocked.insertOne).not.toHaveBeenCalled();
    });

    it('sem configuração ou com falha não derruba quem chamou e mantém a emissão manual', async () => {
      vi.stubEnv('CREDENTIAL_SIGNING_KEY_JSON', undefined);
      await expect(issueCredentialAutomatically(attemptId)).resolves.toBeNull();
      expect(mocked.insertOne).not.toHaveBeenCalled();

      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await stubConfig();
      mocked.insertOne.mockRejectedValueOnce(new Error('banco fora'));
      await expect(issueCredentialAutomatically(attemptId)).resolves.toBeNull();
      expect(warn).toHaveBeenCalledWith('Falha na emissão automática do certificado:', 'banco fora');
      warn.mockRestore();
    });

    it('registra falha que não é Error sem derrubar quem chamou', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await stubConfig();
      mocked.insertOne.mockRejectedValueOnce('falha crua');
      await expect(issueCredentialAutomatically(attemptId)).resolves.toBeNull();
      expect(warn).toHaveBeenCalledWith('Falha na emissão automática do certificado:', 'falha crua');
      warn.mockRestore();
    });
  });

  it('cobre validações de URL/JSON na config, erros inesperados, trilha desconhecida e falhas de e-mail', async () => {
    vi.stubEnv('CREDENTIAL_BASE_URL', 'nao-e-url');
    vi.stubEnv('CREDENTIAL_ISSUER_NAME', 'DataProof');
    vi.stubEnv('CREDENTIAL_SIGNING_KEY_JSON', '{}');
    expect(() => credentialIssueConfig()).toThrow('origem HTTPS');

    vi.stubEnv('CREDENTIAL_BASE_URL', 'http://example.test');
    expect(() => credentialIssueConfig()).toThrow('origem HTTPS');

    vi.stubEnv('CREDENTIAL_BASE_URL', 'https://example.test');
    vi.stubEnv('CREDENTIAL_SIGNING_KEY_JSON', '{invalido');
    expect(() => credentialIssueConfig()).toThrow('Chave de credencial inválida');

    const config = await testConfig();
    vi.stubEnv('CREDENTIAL_BASE_URL', config.baseUrl);
    vi.stubEnv('CREDENTIAL_ISSUER_NAME', config.issuerName);
    vi.stubEnv('CREDENTIAL_SIGNING_KEY_JSON', JSON.stringify({ ...config.signingKey, id: 'https://example.test/issuers/dataproof#outro' }));
    expect(() => credentialIssueConfig()).toThrow('Chave de credencial inválida');

    // Erro não-configuração em getOwnCredentialStatus deve propagar
    const canParseSpy = vi.spyOn(URL, 'canParse').mockImplementationOnce(() => { throw new TypeError('falha inesperada'); });
    await expect(getOwnCredentialStatus(session, String(attemptId))).rejects.toThrow('falha inesperada');
    canParseSpy.mockRestore();

    // Trilha desconhecida em signAttemptCredential
    mocked.getOwnAttempt.mockResolvedValueOnce({ ...attempt, trackId: 'inexistente' as never });
    await expect(issueApprovedCredential(session, String(attemptId), config)).rejects.toThrow('Trilha não reconhecida');

    // Erro não-11000 no insertOne propaga
    mocked.insertOne.mockRejectedValueOnce(new Error('erro mongo'));
    await expect(issueApprovedCredential(session, String(attemptId), config)).rejects.toThrow('erro mongo');

    // Credencial não persistida após insertOne sem erro
    mocked.insertOne.mockResolvedValueOnce({ insertedId: new ObjectId() });
    mocked.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    await expect(issueApprovedCredential(session, String(attemptId), config)).rejects.toThrow('não foi persistida');

    // notifyCertificateIssued: usuário sem email, e-mail não configurado e erro não-Error
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let saved: CredentialDoc | undefined;
    mocked.findOne.mockImplementation(async () => saved ?? null);
    mocked.insertOne.mockImplementation(async (record: CredentialDoc) => { saved = record; return { insertedId: record._id }; });

    mocked.findUser.mockResolvedValueOnce(null);
    await issueApprovedCredential(session, String(attemptId), config);
    expect(mocked.sendEmail).not.toHaveBeenCalled();

    saved = undefined;
    mocked.sendEmail.mockRejectedValueOnce(new Error('Envio de e-mail não configurado.'));
    await issueApprovedCredential(session, String(attemptId), config);
    expect(warn).not.toHaveBeenCalled();

    saved = undefined;
    mocked.sendEmail.mockRejectedValueOnce('falha textual');
    await issueApprovedCredential(session, String(attemptId), config);
    expect(warn).toHaveBeenCalledWith('Falha ao enviar o certificado por e-mail:', 'falha textual');
    warn.mockRestore();

    // Fallback para credentialIssueConfig() quando config é omitido
    saved = undefined;
    vi.stubEnv('CREDENTIAL_BASE_URL', config.baseUrl);
    vi.stubEnv('CREDENTIAL_ISSUER_NAME', config.issuerName);
    vi.stubEnv('CREDENTIAL_SIGNING_KEY_JSON', JSON.stringify(config.signingKey));
    await expect(issueApprovedCredential(session, String(attemptId))).resolves.toMatchObject({ status: 'active' });
  });
});
