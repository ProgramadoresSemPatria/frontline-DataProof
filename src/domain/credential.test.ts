import { describe, expect, it } from 'vitest';
import { BADGE_CONTEXTS, buildBadge } from './credential';

describe('conteúdo público da credencial', () => {
  it('usa os contextos na ordem exigida e um sujeito opaco', () => {
    const badge = buildBadge({
      id: 'https://example.test/credentials/1', issuerId: 'https://example.test/issuers/dataproof',
      issuerName: 'DataProof', subjectId: 'urn:uuid:11111111-1111-4111-8111-111111111111',
      achievementId: 'https://example.test/achievements/data-engineer', achievementName: 'Data Engineer',
      description: 'Certificação prática', criteria: 'Prova aprovada', validFrom: '2026-12-09T00:00:00Z',
    });
    expect(badge['@context']).toEqual(BADGE_CONTEXTS);
    expect(badge.type).toEqual(['VerifiableCredential', 'OpenBadgeCredential']);
    expect(badge.credentialSubject.id).toMatch(/^urn:uuid:/);
    expect(JSON.stringify(badge)).not.toContain('email');
  });

  it('inclui contexto e entrada de status quando credentialStatus é fornecido', () => {
    const statusEntry = {
      id: 'https://example.test/status/1#0',
      type: 'BitstringStatusListEntry' as const,
      statusPurpose: 'revocation' as const,
      statusListIndex: '0',
      statusListCredential: 'https://example.test/status/1',
    };
    const badge = buildBadge({
      id: 'https://example.test/credentials/2',
      issuerId: 'https://example.test/issuers/dataproof',
      issuerName: 'DataProof',
      subjectId: 'urn:uuid:22222222-2222-4222-8222-222222222222',
      achievementId: 'https://example.test/achievements/data-engineer',
      achievementName: 'Data Engineer',
      description: 'Certificação prática',
      criteria: 'Prova aprovada',
      validFrom: '2026-12-09T00:00:00Z',
      credentialStatus: statusEntry,
    });
    expect(badge['@context']).toHaveLength(3);
    expect(badge.credentialStatus).toEqual(statusEntry);
  });
});
