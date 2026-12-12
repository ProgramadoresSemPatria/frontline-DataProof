import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { publicOrigin } from './public-url';

const makeHeaders = (entries: Record<string, string>) => ({
  get(name: string) {
    const key = Object.keys(entries).find(k => k.toLowerCase() === name.toLowerCase());
    return key ? entries[key] : null;
  },
});

describe('publicOrigin', () => {
  it('usa x-forwarded-proto e x-forwarded-host quando presentes e válidos', () => {
    const headers = makeHeaders({
      host: 'internal:3000',
      'x-forwarded-host': 'demo.dataproof.app, proxy.internal',
      'x-forwarded-proto': 'https, http',
    });
    expect(publicOrigin(headers, 'http://localhost:3000/tentativas/1')).toBe('https://demo.dataproof.app');
  });

  it('usa host direto quando não há x-forwarded-*', () => {
    const headers = makeHeaders({ host: '127.0.0.1:3100' });
    expect(publicOrigin(headers, 'http://localhost:3000')).toBe('http://127.0.0.1:3100');
  });

  it('ignora cabeçalhos malformados ou tentativas de injeção mantendo o fallback seguro', () => {
    const headers = makeHeaders({
      'x-forwarded-host': 'evil.test/caminho?x=1',
      'x-forwarded-proto': 'javascript',
    });
    expect(publicOrigin(headers, 'http://localhost:3000')).toBe('http://localhost:3000');
  });
});
