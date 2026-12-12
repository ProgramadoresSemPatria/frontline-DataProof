import 'server-only';
import { gzipSync, gunzipSync } from 'node:zlib';
import type { Db } from 'mongodb';
import type { SignedBadge } from '@/domain/credential';
import { STATUS_LIST_BITS, STATUS_LIST_BYTES, setStatusBit, type StatusListCredential } from '@/domain/status-list';
import { STATUS_LIST_CONTEXT } from '@/domain/status-list-context';
import type { CredentialIssueConfig } from './credential';
import { signCredentialDocument } from './credential-crypto';
import { col } from './db';

export const STATUS_LIST_ID = 'dataproof';
export type SignedStatusList = StatusListCredential & { proof: SignedBadge['proof'] };

export function statusListUrl(baseUrl: string): string {
  return `${baseUrl}/status/${STATUS_LIST_ID}`;
}

/** Reserva o próximo índice livre da lista; o contador é atômico no MongoDB. */
export async function allocateStatusListIndex(database: Db): Promise<number> {
  const counter = await col.statusListCounters(database).findOneAndUpdate(
    { _id: STATUS_LIST_ID },
    { $inc: { next: 1 }, $setOnInsert: { createdAt: new Date() } },
    { upsert: true, returnDocument: 'before' },
  );
  const index = counter?.next ?? 0;
  if (index >= STATUS_LIST_BITS) throw new Error('Lista de status sem índices livres.');
  return index;
}

/** encodedList é multibase base64url (prefixo `u`) de uma bitstring comprimida com GZIP. */
export function encodeStatusList(bits: Uint8Array): string {
  if (bits.length !== STATUS_LIST_BYTES) throw new RangeError('Lista de status com tamanho inválido.');
  return `u${gzipSync(bits).toString('base64url')}`;
}

export function decodeStatusList(encodedList: string): Uint8Array {
  if (!encodedList.startsWith('u')) throw new Error('Lista de status precisa estar em base64url multibase.');
  const bits = gunzipSync(Buffer.from(encodedList.slice(1), 'base64url'));
  if (bits.length !== STATUS_LIST_BYTES) throw new Error('Lista de status com tamanho inesperado.');
  return new Uint8Array(bits);
}

/** A lista é derivada do estado atual; revogar muda o bit na próxima leitura, sem cache. */
export async function buildStatusList(database: Db, config: CredentialIssueConfig): Promise<SignedStatusList> {
  const records = await col.credentials(database)
    .find({ statusListIndex: { $exists: true } }, { projection: { statusListIndex: 1, status: 1 } })
    .toArray();
  const bits = new Uint8Array(STATUS_LIST_BYTES);
  for (const record of records) {
    if (record.status === 'revoked' && record.statusListIndex !== undefined) setStatusBit(bits, record.statusListIndex);
  }
  const url = statusListUrl(config.baseUrl);
  const list: StatusListCredential = {
    '@context': ['https://www.w3.org/ns/credentials/v2', STATUS_LIST_CONTEXT],
    id: url,
    type: ['VerifiableCredential', 'BitstringStatusListCredential'],
    issuer: `${config.baseUrl}/issuers/dataproof`,
    validFrom: new Date().toISOString(),
    credentialSubject: {
      id: `${url}#list`,
      type: 'BitstringStatusList',
      statusPurpose: 'revocation',
      encodedList: encodeStatusList(bits),
    },
  };
  const { signed } = await signCredentialDocument(list, config.signingKey);
  return signed;
}
