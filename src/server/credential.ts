import 'server-only';
import { randomUUID } from 'node:crypto';
import { MongoServerError, ObjectId } from 'mongodb';
import { z } from 'zod';
import { buildBadge } from '@/domain/credential';
import { DEFAULT_POLICY } from '@/domain/scoring';
import { getTrack } from '@/domain/tracks';
import { col, db, type CredentialDoc } from './db';
import { signBadge, type SerializedSigningKey } from './credential-crypto';
import { getOwnAttempt, PolicyError } from './learning';
import type { Session } from './session';

const signingKeySchema = z.object({
  type: z.literal('Multikey'), id: z.string().url(), controller: z.string().url(),
  publicKeyMultibase: z.string().startsWith('z'), secretKeyMultibase: z.string().startsWith('z'),
}).strict();

export type CredentialIssueConfig = { baseUrl: string; issuerName: string; signingKey: SerializedSigningKey };

/** Chave privada só vem do ambiente e nunca é salva ou enviada ao cliente. */
export function credentialIssueConfig(): CredentialIssueConfig {
  const baseUrl = process.env.CREDENTIAL_BASE_URL;
  const issuerName = process.env.CREDENTIAL_ISSUER_NAME;
  const keyJson = process.env.CREDENTIAL_SIGNING_KEY_JSON;
  if (!baseUrl || !issuerName || !keyJson) throw new Error('Emissão de credenciais não configurada.');
  const base = new URL(baseUrl);
  if (base.protocol !== 'https:' || base.pathname !== '/' || base.search || base.hash) {
    throw new Error('CREDENTIAL_BASE_URL precisa ser uma origem HTTPS.');
  }
  let parsedKey: unknown;
  try { parsedKey = JSON.parse(keyJson); }
  catch { throw new Error('Chave de credencial inválida.'); }
  return { baseUrl: base.origin, issuerName, signingKey: signingKeySchema.parse(parsedKey) };
}

/** Serviço interno: ainda sem rota de emissão até a decisão da frente B entrar na main. */
export async function issueApprovedCredential(session: Session, attemptId: string, config: CredentialIssueConfig): Promise<CredentialDoc> {
  const attempt = await getOwnAttempt(session, attemptId);
  if (!attempt.userId.equals(session.userId)) throw new PolicyError('Só o titular pode emitir a própria credencial.');
  if (attempt.state !== 'approved' || DEFAULT_POLICY.status !== 'approved') {
    throw new PolicyError('A tentativa e a política de nota precisam estar aprovadas.');
  }
  const database = await db();
  const credentials = col.credentials(database);
  const existing = await credentials.findOne({ attemptId: attempt._id });
  if (existing) return existing;
  const track = getTrack(attempt.trackId);
  if (!track) throw new PolicyError('Trilha não reconhecida.');
  const issuerId = `${config.baseUrl}/issuers/dataproof`;
  const credentialId = new ObjectId();
  const issuedAt = new Date();
  const badge = buildBadge({ id: `${config.baseUrl}/credentials/${credentialId}`, issuerId,
    issuerName: config.issuerName, subjectId: `urn:uuid:${randomUUID()}`,
    achievementId: `${config.baseUrl}/achievements/${track.id}`, achievementName: track.title,
    description: `Certificação prática em ${track.title}.`,
    criteria: `Aprovação na prova prática DataProof com nota mínima ${DEFAULT_POLICY.passScore} e os mínimos por componente da política ${DEFAULT_POLICY.version}.`,
    validFrom: issuedAt.toISOString(),
  });
  const { signed, publicKey } = await signBadge(badge, config.signingKey);
  const record: CredentialDoc = { _id: credentialId, attemptId: attempt._id, userId: session.userId,
    credential: signed, publicKey, policyVersion: DEFAULT_POLICY.version, status: 'active', createdAt: issuedAt };
  try { await credentials.insertOne(record); }
  catch (error) {
    if (!(error instanceof MongoServerError && error.code === 11000)) throw error;
  }
  const saved = await credentials.findOne({ attemptId: attempt._id });
  if (!saved) throw new Error('A credencial não foi persistida.');
  return saved;
}
