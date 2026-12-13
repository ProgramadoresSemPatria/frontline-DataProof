import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocked = vi.hoisted(() => ({
  connect: vi.fn(),
  close: vi.fn(),
  db: vi.fn(),
  command: vi.fn(),
  createIndex: vi.fn(),
  attachDatabasePool: vi.fn(),
}));

vi.mock('@vercel/functions', () => ({ attachDatabasePool: mocked.attachDatabasePool }));
vi.mock('./env', () => ({ env: () => ({ MONGODB_URI: 'mongodb://localhost:27017', MONGODB_DB: 'dataproof_test' }) }));
vi.mock('mongodb', () => ({
  MongoClient: class MockMongoClient {
    connect = mocked.connect;
    close = mocked.close;
    db = mocked.db;
  },
}));

describe('conexão, coleções e índices do MongoDB (db)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete (globalThis as Record<string, unknown>).__mongo;
    const fakeDb = {
      command: mocked.command,
      collection: vi.fn((name: string) => ({ name, createIndex: mocked.createIndex })),
    };
    mocked.connect.mockResolvedValue({ db: mocked.db, close: mocked.close });
    mocked.close.mockResolvedValue(undefined);
    mocked.db.mockReturnValue(fakeDb);
    mocked.command.mockResolvedValue({ ok: 1 });
    mocked.createIndex.mockResolvedValue('idx');
  });

  afterEach(async () => {
    const mod = await import('./db');
    await mod.closeDb();
    vi.resetModules();
  });

  it('conecta uma vez, garante índices, faz ping e fecha a conexão', async () => {
    const { col, db, pingDb, closeDb } = await import('./db');

    const database = await db();
    expect(mocked.attachDatabasePool).toHaveBeenCalledTimes(1);
    expect(mocked.createIndex).toHaveBeenCalled();

    // Segunda chamada reutiliza conexão e promise de índices
    const callsBefore = mocked.createIndex.mock.calls.length;
    await db();
    expect(mocked.createIndex).toHaveBeenCalledTimes(callsBefore);

    // Todas as coleções expostas em col
    for (const fn of Object.values(col)) {
      expect(fn(database)).toBeDefined();
    }

    await pingDb();
    expect(mocked.command).toHaveBeenCalledWith({ ping: 1 });

    await closeDb();
    expect(mocked.close).toHaveBeenCalledTimes(1);
    // Fechar novamente sem cliente ativo é no-op
    await closeDb();
    expect(mocked.close).toHaveBeenCalledTimes(1);
  });

  it('limpa o cache quando connect falha e quando ensureIndexes falha', async () => {
    const { db } = await import('./db');

    mocked.connect.mockRejectedValueOnce(new Error('falha de rede'));
    mocked.close.mockRejectedValueOnce(new Error('close ignorado'));
    await expect(db()).rejects.toThrow('falha de rede');

    // Próxima chamada tenta de novo; agora falha na criação de índice
    mocked.createIndex.mockRejectedValueOnce(new Error('erro de índice'));
    await expect(db()).rejects.toThrow('erro de índice');

    // Após erro de índice, nova chamada tenta criar índices novamente e conclui
    await expect(db()).resolves.toBeDefined();
  });
});
