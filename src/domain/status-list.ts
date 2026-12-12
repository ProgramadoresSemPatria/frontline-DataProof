/** Bitstring Status List v1.0: lista mínima de 131.072 bits (16 KiB), índice 0-based. */
export const STATUS_LIST_BITS = 131_072;
export const STATUS_LIST_BYTES = STATUS_LIST_BITS / 8;

function assertIndex(index: number) {
  if (!Number.isInteger(index) || index < 0 || index >= STATUS_LIST_BITS) {
    throw new RangeError('Índice fora da lista de status.');
  }
}

function assertBits(bits: Uint8Array) {
  if (bits.length !== STATUS_LIST_BYTES) throw new RangeError('Lista de status com tamanho inválido.');
}

export function setStatusBit(bits: Uint8Array, index: number) {
  assertIndex(index);
  assertBits(bits);
  bits[index >> 3] |= 1 << (index & 7);
}

export function getStatusBit(bits: Uint8Array, index: number): boolean {
  assertIndex(index);
  assertBits(bits);
  return (bits[index >> 3] & (1 << (index & 7))) !== 0;
}

export type BitstringStatusListEntry = {
  id: string;
  type: 'BitstringStatusListEntry';
  statusPurpose: 'revocation';
  statusListIndex: string;
  statusListCredential: string;
};

export type StatusListCredentialSubject = {
  id: string;
  type: 'BitstringStatusList';
  statusPurpose: 'revocation';
  encodedList: string;
};

export type StatusListCredential = {
  '@context': readonly string[];
  id: string;
  type: readonly ['VerifiableCredential', 'BitstringStatusListCredential'];
  issuer: string;
  validFrom: string;
  credentialSubject: StatusListCredentialSubject;
};
