import { describe, expect, it } from 'vitest';
import { SEB_PASS_TTL_MS, createSebPass, isSebRequest, isValidSebPass, sebConfigKeyHash, sebLaunchUrl } from './seb';

const KEY = 'a'.repeat(64);
const URL_PROVA = 'https://dataproof.example/tentativas/abc/desafio';

describe('validação do Safe Exam Browser', () => {
  it('hash = SHA-256(URL + Config Key) e ignora o fragmento', () => {
    expect(sebConfigKeyHash(URL_PROVA, KEY)).toMatch(/^[0-9a-f]{64}$/);
    expect(sebConfigKeyHash(`${URL_PROVA}#topo`, KEY)).toBe(sebConfigKeyHash(URL_PROVA, KEY));
  });

  it('aceita o hash certo, também em maiúsculas', () => {
    const hash = sebConfigKeyHash(URL_PROVA, KEY);
    expect(isSebRequest(URL_PROVA, hash, [KEY])).toBe(true);
    expect(isSebRequest(URL_PROVA, hash.toUpperCase(), ['outra', KEY])).toBe(true);
  });

  it('recusa sem header, com outra configuração ou hash de outra página', () => {
    expect(isSebRequest(URL_PROVA, null, [KEY])).toBe(false);
    expect(isSebRequest(URL_PROVA, sebConfigKeyHash(URL_PROVA, 'b'.repeat(64)), [KEY])).toBe(false);
    expect(isSebRequest(URL_PROVA, sebConfigKeyHash('https://dataproof.example/outra', KEY), [KEY])).toBe(false);
    expect(isSebRequest(URL_PROVA, 'curto', [KEY])).toBe(false);
  });
});

describe('passe SEB (cookie da tentativa)', () => {
  const SECRET = 's'.repeat(32);
  const NOW = 1_800_000_000_000;

  it('vale para a mesma tentativa até expirar', () => {
    const pass = createSebPass(SECRET, 'tentativa-1', NOW);
    expect(isValidSebPass(SECRET, 'tentativa-1', pass, NOW + 1000)).toBe(true);
    expect(isValidSebPass(SECRET, 'tentativa-1', pass, NOW + SEB_PASS_TTL_MS)).toBe(false);
  });

  it('recusa outra tentativa, assinatura alterada, prazo alterado ou vazio', () => {
    const pass = createSebPass(SECRET, 'tentativa-1', NOW);
    const [expires, signature] = pass.split('.');
    expect(isValidSebPass(SECRET, 'tentativa-2', pass, NOW)).toBe(false);
    expect(isValidSebPass(SECRET, 'tentativa-1', `${expires}.${'0'.repeat(64)}`, NOW)).toBe(false);
    expect(isValidSebPass(SECRET, 'tentativa-1', `${Number(expires) + 1}.${signature}`, NOW)).toBe(false);
    expect(isValidSebPass(SECRET, 'tentativa-1', undefined, NOW)).toBe(false);
    expect(isValidSebPass(SECRET, 'tentativa-1', 'lixo', NOW)).toBe(false);
  });
});

describe('link de abertura do SEB', () => {
  it('usa sebs:// em https e seb:// em http', () => {
    expect(sebLaunchUrl('https://prova.dataproof.test')).toBe('sebs://prova.dataproof.test/dataproof.seb');
    expect(sebLaunchUrl('http://127.0.0.1:3100')).toBe('seb://127.0.0.1:3100/dataproof.seb');
  });
});
