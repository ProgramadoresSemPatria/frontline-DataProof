import 'server-only';
import { randomUUID } from 'node:crypto';
import { MongoServerError, ObjectId, type Db } from 'mongodb';
import { z } from 'zod';
import { buildBadge } from '@/domain/credential';
import { DEFAULT_POLICY } from '@/domain/scoring';
import { getTrack } from '@/domain/tracks';
import { col, db, type AttemptDoc, type CredentialDoc } from './db';
import { signBadge, type SerializedSigningKey } from './credential-crypto';
import { sendCertificateEmail } from './email';
import { getOwnAttempt, PolicyError } from './learning';
import { allocateStatusListIndex, statusListUrl } from './status-list';
import type { Session } from './session';

const signingKeySchema = z.object({
  '@context': z.literal('https://w3id.org/security/multikey/v1').optional(),
  type: z.literal('Multikey'), id: z.string().url(), controller: z.string().url(),
  publicKeyMultibase: z.string().startsWith('z'), secretKeyMultibase: z.string().startsWith('z'),
}).strict();

export type CredentialIssueConfig = { baseUrl: string; issuerName: string; signingKey: SerializedSigningKey };
export class CredentialConfigurationError extends Error {}

async function canIssueCredential(database: Db, attempt: AttemptDoc): Promise<boolean> {
  if (!attempt.submittedAt || ['created', 'in_progress', 'infra_failure', 'failed', 'disqualified'].includes(attempt.state) ||
      DEFAULT_POLICY.status !== 'approved') return false;
  const ownership = { attemptId: attempt._id, userId: attempt.userId };
  const decision = await col.decisions(database).findOne(ownership);
  if (!decision?.score.passed || decision.score.policyStatus !== 'approved' ||
      decision.score.policyVersion !== DEFAULT_POLICY.version) return false;
  const [latestSubmission, appeal] = await Promise.all([
    col.submissions(database).find(ownership).sort({ createdAt: -1 }).limit(1).next(),
    col.appeals(database).findOne({ ...ownership, decisionId: decision._id }),
  ]);
  return Boolean(latestSubmission?._id.equals(decision.submissionId)) &&
    (appeal ? appeal.review?.outcome : decision.decision.outcome) === 'aprovar';
}

/** Chave privada só vem do ambiente e nunca é salva ou enviada ao cliente. */
export function credentialIssueConfig(): CredentialIssueConfig {
  const baseUrl = process.env.CREDENTIAL_BASE_URL;
  const issuerName = process.env.CREDENTIAL_ISSUER_NAME;
  const keyJson = process.env.CREDENTIAL_SIGNING_KEY_JSON;
  if (!baseUrl || !issuerName?.trim() || !keyJson) throw new CredentialConfigurationError('Emissão de credenciais não configurada.');
  if (!URL.canParse(baseUrl)) throw new CredentialConfigurationError('CREDENTIAL_BASE_URL precisa ser uma origem HTTPS.');
  const base = new URL(baseUrl);
  if (base.protocol !== 'https:' || base.pathname !== '/' || base.search || base.hash || base.username || base.password) {
    throw new CredentialConfigurationError('CREDENTIAL_BASE_URL precisa ser uma origem HTTPS.');
  }
  let parsedKey: unknown;
  try { parsedKey = JSON.parse(keyJson); }
  catch { throw new CredentialConfigurationError('Chave de credencial inválida.'); }
  const signingKey = signingKeySchema.safeParse(parsedKey);
  const issuerId = `${base.origin}/issuers/dataproof`;
  if (!signingKey.success || signingKey.data.controller !== issuerId ||
      signingKey.data.id !== `${issuerId}#${signingKey.data.publicKeyMultibase}`) {
    throw new CredentialConfigurationError('Chave de credencial inválida.');
  }
  return { baseUrl: base.origin, issuerName, signingKey: signingKey.data };
}

export async function getOwnCredentialStatus(session: Session, attemptId: string) {
  const attempt = await getOwnAttempt(session, attemptId);
  if (!attempt.userId.equals(session.userId)) return { status: 'ineligible' } as const;
  const database = await db();
  const existing = await col.credentials(database).findOne({ attemptId: attempt._id, userId: session.userId }, { projection: { _id: 1 } });
  if (existing) return { status: 'issued', id: existing._id.toHexString() } as const;
  if (!await canIssueCredential(database, attempt)) return { status: 'ineligible' } as const;
  try {
    credentialIssueConfig();
    return { status: 'eligible' } as const;
  } catch (error) {
    if (error instanceof CredentialConfigurationError) return { status: 'unavailable' } as const;
    throw error;
  }
}

/** A decisão persistida e a revisão humana governam a emissão. */
export async function issueApprovedCredential(session: Session, attemptId: string, config?: CredentialIssueConfig): Promise<CredentialDoc> {
  const attempt = await getOwnAttempt(session, attemptId);
  if (!attempt.userId.equals(session.userId)) throw new PolicyError('Só o titular pode emitir a própria credencial.');
  return issueForAttempt(await db(), attempt, config);
}

/**
 * Emissão automática, chamada pelo servidor quando a decisão aprova ou quando a revisão humana aprova a contestação.
 * Nunca derruba quem chamou: sem configuração ou com falha, a tentativa segue elegível para a emissão manual.
 */
export async function issueCredentialAutomatically(attemptId: ObjectId): Promise<CredentialDoc | null> {
  try {
    const database = await db();
    const attempt = await col.attempts(database).findOne({ _id: attemptId });
    if (!attempt || !await canIssueCredential(database, attempt)) return null;
    return await issueForAttempt(database, attempt, credentialIssueConfig());
  } catch (error) {
    if (error instanceof CredentialConfigurationError || error instanceof PolicyError) return null;
    console.warn('Falha na emissão automática do certificado:', error instanceof Error ? error.message : error);
    return null;
  }
}

async function issueForAttempt(database: Db, attempt: AttemptDoc, config?: CredentialIssueConfig): Promise<CredentialDoc> {
  if (!await canIssueCredential(database, attempt)) {
    throw new PolicyError('A entrega final, a decisão e a nota precisam estar aprovadas.');
  }
  const credentials = col.credentials(database);
  const ownership = { attemptId: attempt._id, userId: attempt.userId };
  const existing = await credentials.findOne(ownership);
  if (existing) return existing;
  const record = await signAttemptCredential(database, attempt, config ?? credentialIssueConfig());
  // Uma contestação pode chegar enquanto a assinatura está sendo preparada.
  if (!await canIssueCredential(database, attempt)) throw new PolicyError('A emissão está indisponível para esta tentativa.');
  let created = false;
  try { await credentials.insertOne(record); created = true; }
  catch (error) {
    if (!(error instanceof MongoServerError && error.code === 11000)) throw error;
  }
  const saved = await credentials.findOne(ownership);
  if (!saved) throw new Error('A credencial não foi persistida.');
  if (created) await notifyCertificateIssued(database, saved);
  return saved;
}

/** O certificado já está emitido; uma falha de e-mail não desfaz nem bloqueia a emissão. */
async function notifyCertificateIssued(database: Db, credential: CredentialDoc): Promise<void> {
  try {
    const user = await col.users(database).findOne({ _id: credential.userId }, { projection: { email: 1, name: 1 } });
    if (!user?.email) return;
    await sendCertificateEmail({
      to: user.email,
      credentialId: credential._id.toHexString(),
      name: user.name,
      achievementName: credential.credential.credentialSubject.achievement.name,
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'Envio de e-mail não configurado.') return;
    console.warn('Falha ao enviar o certificado por e-mail:', error instanceof Error ? error.message : error);
  }
}

async function signAttemptCredential(database: Db, attempt: AttemptDoc, config: CredentialIssueConfig): Promise<CredentialDoc> {
  const track = getTrack(attempt.trackId);
  if (!track) throw new PolicyError('Trilha não reconhecida.');
  const issuerId = `${config.baseUrl}/issuers/dataproof`;
  const credentialId = new ObjectId();
  const issuedAt = new Date();
  const statusListIndex = await allocateStatusListIndex(database);
  const listUrl = statusListUrl(config.baseUrl);
  const badge = buildBadge({ id: `${config.baseUrl}/credentials/${credentialId}`, issuerId,
    issuerName: config.issuerName, subjectId: `urn:uuid:${randomUUID()}`,
    achievementId: `${config.baseUrl}/achievements/${track.id}`, achievementName: track.title,
    description: `Certificação prática em ${track.title}.`,
    criteria: `Aprovação na prova prática DataProof com nota mínima ${DEFAULT_POLICY.passScore} e os mínimos por componente da política ${DEFAULT_POLICY.version}.`,
    validFrom: issuedAt.toISOString(),
    credentialStatus: { id: `${listUrl}#${statusListIndex}`, type: 'BitstringStatusListEntry',
      statusPurpose: 'revocation', statusListIndex: String(statusListIndex), statusListCredential: listUrl },
  });
  const { signed, publicKey } = await signBadge(badge, config.signingKey);
  return { _id: credentialId, attemptId: attempt._id, userId: attempt.userId,
    credential: signed, publicKey, policyVersion: DEFAULT_POLICY.version, status: 'active', createdAt: issuedAt,
    statusListIndex };
}
