import 'server-only';
// @ts-expect-error Biblioteca ainda não publica tipos TypeScript.
import * as Ed25519Multikey from '@digitalbazaar/ed25519-multikey';
// @ts-expect-error Biblioteca ainda não publica tipos TypeScript.
import { DataIntegrityProof } from '@digitalbazaar/data-integrity';
// @ts-expect-error Biblioteca ainda não publica tipos TypeScript.
import { cryptosuite } from '@digitalbazaar/eddsa-rdfc-2022-cryptosuite';
// @ts-expect-error Biblioteca ainda não publica tipos TypeScript.
import jsigs from 'jsonld-signatures';
// @ts-expect-error Biblioteca ainda não publica tipos TypeScript.
import obContext from '@digitalcredentials/open-badges-context';
// @ts-expect-error Biblioteca ainda não publica tipos TypeScript.
import * as vcContext from '@digitalbazaar/credentials-context';
// @ts-expect-error Biblioteca ainda não publica tipos TypeScript.
import diContext from '@digitalbazaar/data-integrity-context';
// @ts-expect-error Biblioteca ainda não publica tipos TypeScript.
import multikeyContext from '@digitalbazaar/multikey-context';
import type { BadgeCredential, SignedBadge } from '@/domain/credential';
import { STATUS_LIST_CONTEXT, STATUS_LIST_CONTEXT_DOCUMENT } from '@/domain/status-list-context';

export type SerializedSigningKey = {
  type: 'Multikey'; id: string; controller: string;
  publicKeyMultibase: string; secretKeyMultibase: string;
};
export type PublicCredentialKey = Omit<SerializedSigningKey, 'secretKeyMultibase'> & { '@context': string };

const fixedContexts = new Map<string, unknown>([
  ...obContext.contexts, ...vcContext.contexts,
  ...diContext.contexts, ...multikeyContext.contexts,
  [STATUS_LIST_CONTEXT, STATUS_LIST_CONTEXT_DOCUMENT],
]);

/** Somente contextos conhecidos e a chave do emissor: JSON-LD não busca URLs fornecidas pelo aluno. */
export function credentialDocumentLoader(publicKey: PublicCredentialKey) {
  const controller = {
    '@context': ['https://www.w3.org/ns/did/v1', 'https://w3id.org/security/multikey/v1'],
    id: publicKey.controller, assertionMethod: [publicKey],
  };
  const known = new Map(fixedContexts);
  known.set(publicKey.id, publicKey);
  known.set(publicKey.controller, controller);
  return async (url: string) => {
    const document = known.get(url);
    if (!document) throw new Error('Contexto ou chave de credencial não reconhecido.');
    return { contextUrl: null, documentUrl: url, document };
  };
}

export async function signBadge(badge: BadgeCredential, serializedKey: SerializedSigningKey) {
  return signCredentialDocument(badge, serializedKey);
}

type IssuerReference = string | { id: string };

function issuerIdOf(document: { issuer: IssuerReference }): string {
  return typeof document.issuer === 'string' ? document.issuer : document.issuer.id;
}

/** Assina qualquer credencial JSON-LD do emissor (badge ou lista de status) com a mesma chave. */
export async function signCredentialDocument<T extends { issuer: IssuerReference }>(document: T, serializedKey: SerializedSigningKey) {
  const issuer = issuerIdOf(document);
  if (serializedKey.controller !== issuer ||
      serializedKey.id !== `${issuer}#${serializedKey.publicKeyMultibase}`) {
    throw new Error('Chave de assinatura não pertence ao emissor configurado.');
  }
  const keyPair = await Ed25519Multikey.from(serializedKey);
  const publicKey = await keyPair.export({ publicKey: true, includeContext: true }) as PublicCredentialKey;
  const signed = await jsigs.sign(document, {
    suite: new DataIntegrityProof({ signer: keyPair.signer(), cryptosuite }),
    purpose: new jsigs.purposes.AssertionProofPurpose(),
    documentLoader: credentialDocumentLoader(publicKey),
  }) as T & { proof: SignedBadge['proof'] };
  return { signed, publicKey };
}

export async function verifyBadgeSignature(badge: SignedBadge, publicKey: PublicCredentialKey): Promise<boolean> {
  return verifyCredentialSignature(badge, publicKey);
}

/** Verifica documento assinado pelo emissor com a chave pública correspondente. */
export async function verifyCredentialSignature(document: object, publicKey: PublicCredentialKey): Promise<boolean> {
  const verified: { verified: boolean } = await jsigs.verify(document, {
    suite: new DataIntegrityProof({ cryptosuite }),
    purpose: new jsigs.purposes.AssertionProofPurpose(),
    documentLoader: credentialDocumentLoader(publicKey),
  });
  return verified.verified;
}
