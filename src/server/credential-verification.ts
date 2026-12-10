import 'server-only';
import { ObjectId } from 'mongodb';
import type { SignedBadge } from '@/domain/credential';
import { col, db, type CredentialDoc } from './db';
import { verifyBadgeSignature, type PublicCredentialKey } from './credential-crypto';

export type VerificationStatus = 'valid' | 'revoked' | 'invalid' | 'not_yet_valid' | 'expired' | 'not_found';
export type CredentialVerification = { status: VerificationStatus; credential?: SignedBadge };

function credentialOrigin(): string {
  const configured = process.env.CREDENTIAL_BASE_URL;
  if (!configured) throw new Error('Origem pública das credenciais não configurada.');
  const url = new URL(configured);
  if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('CREDENTIAL_BASE_URL precisa ser uma origem HTTPS.');
  }
  return url.origin;
}

function trustedKey(record: CredentialDoc, origin: string): boolean {
  const issuer = `${origin}/issuers/dataproof`;
  const key = record.publicKey;
  const badge = record.credential;
  return badge?.id === `${origin}/credentials/${record._id}` &&
    badge?.issuer?.id === issuer && key?.controller === issuer &&
    key?.id === `${issuer}#${key.publicKeyMultibase}` &&
    badge?.proof?.verificationMethod === key.id &&
    badge?.proof?.proofPurpose === 'assertionMethod';
}

/** Verifica a credencial armazenada contra a origem do DataProof, assinatura e estado atual. */
export async function verifyStoredCredential(id: string): Promise<CredentialVerification> {
  if (!ObjectId.isValid(id) || String(new ObjectId(id)) !== id.toLowerCase()) return { status: 'not_found' };
  const record = await col.credentials(await db()).findOne({ _id: new ObjectId(id) });
  if (!record) return { status: 'not_found' };
  const origin = credentialOrigin();
  const credential = record.credential;
  if (!trustedKey(record, origin)) return { status: 'invalid' };
  let signatureValid = false;
  try { signatureValid = await verifyBadgeSignature(credential, record.publicKey); }
  catch { /* Provas malformadas também são inválidas. */ }
  if (!signatureValid) return { status: 'invalid' };
  const validFrom = Date.parse(credential.validFrom);
  if (!Number.isFinite(validFrom)) return { status: 'invalid' };
  if (validFrom > Date.now()) return { status: 'not_yet_valid', credential };
  const validUntil = (credential as SignedBadge & { validUntil?: unknown }).validUntil;
  if (validUntil !== undefined) {
    if (typeof validUntil !== 'string' || !Number.isFinite(Date.parse(validUntil))) return { status: 'invalid' };
    if (Date.parse(validUntil) <= Date.now()) return { status: 'expired', credential };
  }
  if (record.status !== 'active' && record.status !== 'revoked') return { status: 'invalid' };
  return { status: record.status === 'revoked' ? 'revoked' : 'valid', credential };
}

/** Chaves usadas por credenciais já emitidas continuam públicas após a rotação. */
export async function publicIssuerKeys(): Promise<PublicCredentialKey[]> {
  const origin = credentialOrigin();
  const issuer = `${origin}/issuers/dataproof`;
  const records = await col.credentials(await db()).find({}, { projection: { publicKey: 1 } }).toArray();
  const keys = new Map<string, PublicCredentialKey>();
  for (const { publicKey } of records) {
    if (publicKey?.controller === issuer && publicKey.id === `${issuer}#${publicKey.publicKeyMultibase}`) {
      keys.set(publicKey.id, { '@context': publicKey['@context'], id: publicKey.id,
        type: 'Multikey', controller: publicKey.controller, publicKeyMultibase: publicKey.publicKeyMultibase });
    }
  }
  return [...keys.values()];
}

export function publicIssuerId(): string { return `${credentialOrigin()}/issuers/dataproof`; }
