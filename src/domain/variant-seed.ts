import { createHmac } from 'node:crypto';

/** Seed por tentativa: HMAC-SHA256(segredo, attemptId) em hex. Mantém a variante fora do repositório. */
export function deriveSeed(secret: string, attemptId: string): string {
  return createHmac('sha256', secret).update(attemptId).digest('hex');
}
