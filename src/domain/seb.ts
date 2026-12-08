import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Safe Exam Browser (SEB) original, sem fork: o SEB envia em cada requisição o header
 * `X-SafeExamBrowser-ConfigKeyHash` = SHA-256(URL absoluta sem fragmento + Config Key), em hex.
 * Como a URL entra no hash, o valor muda a cada página e não serve para reaproveitar em outra.
 */
export const SEB_CONFIG_KEY_HEADER = 'x-safeexambrowser-configkeyhash';

export function sebConfigKeyHash(url: string, configKey: string): string {
  return createHash('sha256').update(url.split('#')[0] + configKey).digest('hex');
}

const sameHex = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** A requisição veio de um SEB com uma das configurações aceitas? */
export function isSebRequest(url: string, headerHash: string | null, configKeys: readonly string[]): boolean {
  if (!headerHash) return false;
  const received = headerHash.trim().toLowerCase();
  return configKeys.some(key => sameHex(sebConfigKeyHash(url, key), received));
}

/**
 * Passe SEB: depois que uma carga de página da prova vem do SEB, o servidor emite um cookie curto,
 * preso à tentativa. Ele cobre as requisições internas do Next (`?_rsc=`), cujo hash o servidor
 * não consegue conferir. Formato: `<expira em ms>.<hmac(segredo, tentativa.expira)>`.
 */
export const SEB_PASS_COOKIE = 'dp_seb';
export const SEB_PASS_TTL_MS = 4 * 60 * 60 * 1000;

const passSignature = (secret: string, attemptId: string, expiresAt: number) =>
  createHmac('sha256', secret).update(`${attemptId}.${expiresAt}`).digest('hex');

export function createSebPass(secret: string, attemptId: string, now: number): string {
  const expiresAt = now + SEB_PASS_TTL_MS;
  return `${expiresAt}.${passSignature(secret, attemptId, expiresAt)}`;
}

export function isValidSebPass(secret: string, attemptId: string, pass: string | undefined, now: number): boolean {
  const [expiresText, signature] = pass?.split('.') ?? [];
  const expiresAt = Number(expiresText);
  if (!signature || !Number.isSafeInteger(expiresAt) || expiresAt <= now) return false;
  return sameHex(passSignature(secret, attemptId, expiresAt), signature);
}

/** Link que abre o SEB já com a configuração da prova (sebs:// = https, seb:// = http). */
export function sebLaunchUrl(siteOrigin: string): string {
  const site = new URL(siteOrigin);
  const scheme = site.protocol === 'https:' ? 'sebs' : 'seb';
  return `${scheme}://${site.host}/dataproof.seb`;
}
