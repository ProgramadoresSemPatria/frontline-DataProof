import { STATUS_LIST_CONTEXT } from './status-list-context';
import type { BitstringStatusListEntry } from './status-list';

export const BADGE_CONTEXTS = [
  'https://www.w3.org/ns/credentials/v2',
  'https://purl.imsglobal.org/spec/ob/v3p0/context-3.0.3.json',
] as const;

export type BadgeCredential = {
  '@context': readonly string[];
  id: string;
  type: readonly ['VerifiableCredential', 'OpenBadgeCredential'];
  issuer: { id: string; type: readonly ['Profile']; name: string };
  validFrom: string;
  credentialStatus?: BitstringStatusListEntry;
  credentialSubject: {
    id: string;
    type: readonly ['AchievementSubject'];
    achievement: {
      id: string;
      type: readonly ['Achievement'];
      name: string;
      description: string;
      criteria: { narrative: string };
    };
  };
};

export type SignedBadge = BadgeCredential & {
  proof: {
    type: 'DataIntegrityProof';
    cryptosuite: 'eddsa-rdfc-2022';
    created: string;
    verificationMethod: string;
    proofPurpose: 'assertionMethod';
    proofValue: string;
  };
};

export function buildBadge(input: {
  id: string; issuerId: string; issuerName: string; subjectId: string;
  achievementId: string; achievementName: string; description: string;
  criteria: string; validFrom: string;
  credentialStatus?: BitstringStatusListEntry;
}): BadgeCredential {
  return {
    '@context': input.credentialStatus ? [...BADGE_CONTEXTS, STATUS_LIST_CONTEXT] : BADGE_CONTEXTS,
    id: input.id,
    type: ['VerifiableCredential', 'OpenBadgeCredential'],
    issuer: { id: input.issuerId, type: ['Profile'], name: input.issuerName },
    validFrom: input.validFrom,
    ...(input.credentialStatus ? { credentialStatus: input.credentialStatus } : {}),
    credentialSubject: {
      id: input.subjectId,
      type: ['AchievementSubject'],
      achievement: {
        id: input.achievementId,
        type: ['Achievement'],
        name: input.achievementName,
        description: input.description,
        criteria: { narrative: input.criteria },
      },
    },
  };
}
