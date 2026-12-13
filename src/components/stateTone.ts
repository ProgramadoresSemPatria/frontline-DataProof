import type { AttemptState } from '@/domain/attempt';

/** Cor da etiqueta de estado da tentativa (só apresentação; estados sem tom ficam neutros). */
export const STATE_TONE: Partial<Record<AttemptState, 'ok' | 'warn' | 'bad'>> = {
  approved: 'ok',
  // infra_failure é pendência da plataforma ("será reprocessada"), não reprovação: aviso, não erro.
  queued: 'warn', evaluating: 'warn', awaiting_defense: 'warn', awaiting_review: 'warn', infra_failure: 'warn',
  failed: 'bad', disqualified: 'bad',
};
