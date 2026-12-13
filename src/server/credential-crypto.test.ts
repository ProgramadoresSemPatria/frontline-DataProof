import { describe, expect, it, vi } from 'vitest';
import { buildBadge } from '@/domain/credential';
import { credentialDocumentLoader, signBadge, verifyBadgeSignature, type SerializedSigningKey } from './credential-crypto';

vi.mock('server-only', () => ({}));

describe('assinatura Ed25519 do Open Badge', () => {
  it('assina com RDFC e detecta adulteração usando só a chave pública', async () => {
    // @ts-expect-error A biblioteca não publica tipos TypeScript.
    const Ed25519Multikey = await import('@digitalbazaar/ed25519-multikey');
    const issuerId = 'https://example.test/issuers/dataproof';
    const generated = await Ed25519Multikey.generate({ controller: issuerId });
    const key = await generated.export({ publicKey: true, secretKey: true }) as SerializedSigningKey;
    const badge = buildBadge({ id: 'https://example.test/credentials/1', issuerId, issuerName: 'DataProof',
      subjectId: 'urn:uuid:11111111-1111-4111-8111-111111111111',
      achievementId: 'https://example.test/achievements/data-engineer', achievementName: 'Data Engineer',
      description: 'Certificação prática', criteria: 'Prova aprovada', validFrom: '2026-12-09T00:00:00Z' });
    const { signed, publicKey } = await signBadge(badge, key);
    expect(signed.proof.cryptosuite).toBe('eddsa-rdfc-2022');
    expect(signed.proof.verificationMethod).toBe(key.id);
    expect(await verifyBadgeSignature(signed, publicKey)).toBe(true);
    const altered = structuredClone(signed);
    altered.credentialSubject.achievement.name = 'Outra trilha';
    expect(await verifyBadgeSignature(altered, publicKey)).toBe(false);
    expect(JSON.stringify(publicKey)).not.toContain('secretKeyMultibase');
    await expect(signBadge(badge, { ...key, controller: 'https://evil.test/issuer' })).rejects.toThrow('não pertence');
    await expect(signBadge(badge, { ...key, id: `${issuerId}#errado` })).rejects.toThrow('não pertence');
    const loader = credentialDocumentLoader(publicKey);
    await expect(loader('https://evil.test/context.json')).rejects.toThrow('não reconhecido');
  });
});
