import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import type { CandidateAnswers } from '@/domain/contracts';
import { checkAndRecordSubmissionSimilarity } from './similarity';

vi.mock('server-only', () => ({}));

const mocked = vi.hoisted(() => ({
  db: vi.fn(),
  findAttempts: vi.fn(),
  findEvent: vi.fn(),
  insertEvent: vi.fn(),
}));

vi.mock('./db', () => ({
  db: mocked.db,
  col: {
    attempts: () => ({ find: mocked.findAttempts }),
    integrityEvents: () => ({ findOne: mocked.findEvent, insertOne: mocked.insertEvent }),
  },
}));

const identicalAnswers: CandidateAnswers = [
  {
    kind: 'practice',
    questionId: 'q1',
    code: `
def calcular_receita_diaria(vendas):
    acumulado = {}
    for item in vendas:
        chave = (item["data"], item["loja"])
        valor = int(item["qtd"]) * int(item["preco"])
        acumulado[chave] = acumulado.get(chave, 0) + valor
    return sorted(acumulado.items())
`,
  },
];

describe('detecção de similaridade no servidor (F7 / P42)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.db.mockResolvedValue({});
    mocked.findEvent.mockResolvedValue(null);
    mocked.insertEvent.mockResolvedValue({ insertedId: new ObjectId() });
  });

  function mockPeers(peers: unknown[]) {
    const toArray = vi.fn().mockResolvedValue(peers);
    const limit = vi.fn().mockReturnValue({ toArray });
    const sort = vi.fn().mockReturnValue({ limit });
    mocked.findAttempts.mockReturnValue({ sort });
  }

  it('registra evento envio_similar quando outro usuário da mesma trilha enviou respostas iguais', async () => {
    const attemptId = new ObjectId();
    const userId = new ObjectId();
    const peerAttemptId = new ObjectId();
    const peerUserId = new ObjectId();
    mockPeers([{ _id: peerAttemptId, userId: peerUserId, candidateAnswers: identicalAnswers }]);

    const match = await checkAndRecordSubmissionSimilarity({
      _id: attemptId,
      userId,
      trackId: 'data-engineer',
      candidateAnswers: identicalAnswers,
    });

    expect(match).toEqual({ peerAttemptId: peerAttemptId.toHexString(), similarity: 1 });
    expect(mocked.findAttempts).toHaveBeenCalledWith(
      expect.objectContaining({
        trackId: 'data-engineer',
        userId: { $ne: userId },
        _id: { $ne: attemptId },
      }),
      expect.anything(),
    );
    expect(mocked.insertEvent).toHaveBeenCalledWith(expect.objectContaining({
      attemptId,
      userId,
      type: 'envio_similar',
      origin: 'app',
      evidence: expect.stringContaining(peerAttemptId.toHexString()),
    }));
  });

  it('não duplica o evento envio_similar quando ele já foi registrado na tentativa', async () => {
    const attemptId = new ObjectId();
    mockPeers([{ _id: new ObjectId(), userId: new ObjectId(), candidateAnswers: identicalAnswers }]);
    mocked.findEvent.mockResolvedValue({ _id: new ObjectId(), attemptId, type: 'envio_similar' });

    const match = await checkAndRecordSubmissionSimilarity({
      _id: attemptId,
      userId: new ObjectId(),
      trackId: 'data-engineer',
      candidateAnswers: identicalAnswers,
    });

    expect(match).not.toBeNull();
    expect(mocked.insertEvent).not.toHaveBeenCalled();
  });
});
