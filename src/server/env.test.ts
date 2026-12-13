import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

describe('validação de variáveis de ambiente (env)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('valida, normaliza opcionais vazios e faz cache na segunda leitura', async () => {
    vi.stubEnv('MONGODB_URI', 'mongodb://localhost:27017');
    vi.stubEnv('MONGODB_DB', 'dataproof_test');
    vi.stubEnv('SESSION_SECRET', 's'.repeat(32));
    vi.stubEnv('VARIANT_SECRET', 'v'.repeat(32));
    vi.stubEnv('A7_AI_ENABLED', '1');
    vi.stubEnv('DATAPROOF_EXAM_DOWNLOAD_URL', '  https://example.test/download  ');
    vi.stubEnv('SEB_QUIT_PASSWORD', '   ');
    vi.stubEnv('SEB_EXAM_KEY_SALT', 'c2FsdA==');

    const { env } = await import('./env');
    const first = env();
    expect(first).toMatchObject({
      MONGODB_URI: 'mongodb://localhost:27017',
      MONGODB_DB: 'dataproof_test',
      A7_AI_ENABLED: '1',
      DATAPROOF_EXAM_DOWNLOAD_URL: 'https://example.test/download',
      SEB_QUIT_PASSWORD: undefined,
      SEB_EXAM_KEY_SALT: 'c2FsdA==',
    });

    vi.stubEnv('MONGODB_DB', 'outro');
    expect(env()).toBe(first);
  });

  it('rejeita configuração incompleta ou segredo curto demais', async () => {
    vi.stubEnv('MONGODB_URI', 'mongodb://localhost:27017');
    vi.stubEnv('SESSION_SECRET', 'curto');
    vi.stubEnv('VARIANT_SECRET', 'v'.repeat(32));

    const { env } = await import('./env');
    expect(() => env()).toThrow(/32 caracteres/);
  });
});
