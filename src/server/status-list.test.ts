import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gzipSync } from 'node:zlib';
import { getStatusBit, STATUS_LIST_BYTES } from '@/domain/status-list';
import { signCredentialDocument } from './credential-crypto';
import { allocateStatusListIndex, buildStatusList, decodeStatusList, encodeStatusList, statusListUrl } from './status-list';

vi.mock('server-only', () => ({}));

const mocked = vi.hoisted(() => ({ find: vi.fn(), toArray: vi.fn(), findOneAndUpdate: vi.fn() }));
vi.mock('./db', () => ({
  col: {
    credentials: () => ({ find: mocked.find }),
    statusListCounters: () => ({ findOneAndUpdate: mocked.findOneAndUpdate }),
  },
}));

const baseUrl = 'https://example.test';
const issuer = `${baseUrl}/issuers/dataproof`;

async function signingKey() {
  // @ts-expect-error A biblioteca não publica tipos TypeScript.
  const multikey = await import('@digitalbazaar/ed25519-multikey');
  const generated = await multikey.generate({ controller: issuer });
  return generated.export({ publicKey: true, secretKey: true });
}

beforeEach(() => {
  mocked.find.mockReturnValue({ toArray: mocked.toArray });
  mocked.toArray.mockResolvedValue([]);
});

afterEach(() => vi.clearAllMocks());

describe('lista de status portátil', () => {
  it('codifica e decodifica em base64url comprimido (GZIP)', () => {
    const bits = new Uint8Array(STATUS_LIST_BYTES);
    bits[0] = 0b0000_0001;
    const encoded = encodeStatusList(bits);
    expect(encoded.startsWith('u')).toBe(true);
    expect(encoded).not.toContain('+');
    expect(encoded).not.toContain('/');
    const decoded = decodeStatusList(encoded);
    expect(decoded.length).toBe(STATUS_LIST_BYTES);
    expect(getStatusBit(decoded, 0)).toBe(true);
    expect(getStatusBit(decoded, 1)).toBe(false);
  });

  it('recusa lista que não está em multibase e lista com tamanho inesperado', () => {
    expect(() => decodeStatusList('abc')).toThrow(/base64url/);
    expect(() => decodeStatusList(`u${gzipSync(Buffer.from([0])).toString('base64url')}`)).toThrow(/tamanho/);
    expect(() => encodeStatusList(new Uint8Array(2))).toThrow(RangeError);
  });

  it('marca na lista só as credenciais revogadas que têm índice', async () => {
    mocked.toArray.mockResolvedValue([
      { statusListIndex: 0, status: 'revoked' },
      { statusListIndex: 5, status: 'active' },
      { status: 'revoked' },
    ]);
    const list = await buildStatusList({} as never, { baseUrl, issuerName: 'DataProof', signingKey: await signingKey() });
    expect(list.id).toBe(statusListUrl(baseUrl));
    expect(list.issuer).toBe(issuer);
    expect(list.type).toEqual(['VerifiableCredential', 'BitstringStatusListCredential']);
    expect(list.credentialSubject.statusPurpose).toBe('revocation');
    const bits = decodeStatusList(list.credentialSubject.encodedList);
    expect(getStatusBit(bits, 0)).toBe(true);
    expect(getStatusBit(bits, 5)).toBe(false);
    expect(list.proof.proofPurpose).toBe('assertionMethod');
    expect(list.proof.verificationMethod).toBe(`${issuer}#${list.proof.verificationMethod.split('#')[1]}`);
  });

  it('recusa assinar lista quando a chave pertence a outro emissor', async () => {
    // @ts-expect-error A biblioteca não publica tipos TypeScript.
    const multikey = await import('@digitalbazaar/ed25519-multikey');
    const generated = await multikey.generate({ controller: `${baseUrl}/issuers/outro` });
    const key = await generated.export({ publicKey: true, secretKey: true });
    await expect(signCredentialDocument({ issuer, '@context': [], id: 'x', type: [] } as never, key))
      .rejects.toThrow(/não pertence/);
  });

  it('aloca índices sequenciais e falha quando a lista atinge o limite', async () => {
    mocked.findOneAndUpdate.mockResolvedValueOnce(null);
    expect(await allocateStatusListIndex({} as never)).toBe(0);

    mocked.findOneAndUpdate.mockResolvedValueOnce({ next: 42 });
    expect(await allocateStatusListIndex({} as never)).toBe(42);

    mocked.findOneAndUpdate.mockResolvedValueOnce({ next: 131_072 });
    await expect(allocateStatusListIndex({} as never)).rejects.toThrow(/sem índices livres/);
  });
});
