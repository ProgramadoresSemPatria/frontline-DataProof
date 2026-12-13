import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MongoServerError, ObjectId } from 'mongodb';
import { MAX_AUDIO_BYTES } from '@/domain/defense-audio';
import type { DefenseAnswerDoc, AttemptDoc } from './db';
import type { Session } from './session';
import { defenseProgress, transcribeAnswer, TRANSCRIPTION_PROCESSING_LEASE_MS } from './transcription';

vi.mock('server-only', () => ({}));
const mocked = vi.hoisted(() => ({
  db: vi.fn(), getOwnAttempt: vi.fn(), audioDurationSeconds: vi.fn(), hasConsent: vi.fn(),
  answerFindOne: vi.fn(), answerFindToArray: vi.fn(), answerInsertOne: vi.fn(), answerUpdateOne: vi.fn(), answerDeleteOne: vi.fn(),
  attemptUpdateOne: vi.fn(), submissionNext: vi.fn(),
}));
vi.mock('./db', () => ({ db: mocked.db, col: {
  submissions: () => ({ find: () => ({ sort: () => ({ limit: () => ({ next: mocked.submissionNext }) }) }) }),
  defenseAnswers: () => ({
    find: () => ({ toArray: mocked.answerFindToArray }),
    findOne: mocked.answerFindOne, insertOne: mocked.answerInsertOne,
    updateOne: mocked.answerUpdateOne, deleteOne: mocked.answerDeleteOne,
  }),
  attempts: () => ({ updateOne: mocked.attemptUpdateOne }),
} }));
vi.mock('./learning', () => ({ getOwnAttempt: mocked.getOwnAttempt, PolicyError: class PolicyError extends Error {} }));
vi.mock('./audio-duration', () => ({ audioDurationSeconds: mocked.audioDurationSeconds, MAX_ANSWER_SECONDS: 75 }));
vi.mock('@/domain/integrity', () => ({ hasConsent: mocked.hasConsent }));

const userId = new ObjectId();
const attemptId = new ObjectId();
const submissionId = new ObjectId();
const session: Session = { userId, role: 'student', name: 'Aluno' };
const transcript = 'Removi duplicatas pela chave do pedido e conferi a soma de receita diária.';

type Filter = { _id?: ObjectId; attemptId?: ObjectId; questionIndex?: number; status?: string;
  createdAt?: Date | { $lte?: Date; $lt?: Date; $gte?: Date }; expiresAt?: { $gt: Date } };

describe('posse da transcrição e progresso da defesa', () => {
  let stored: DefenseAnswerDoc | null;
  let marked: number;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    stored = null;
    marked = 0;
    mocked.hasConsent.mockReturnValue(true);
    mocked.db.mockResolvedValue({});
    mocked.getOwnAttempt.mockImplementation(async () => ({
      _id: attemptId, userId, trackId: 'data-engineer', state: 'submitted', submittedAt: new Date(),
      consent: {}, defenseAnsweredIndices: [],
    }) as unknown as AttemptDoc);
    mocked.submissionNext.mockResolvedValue({ _id: submissionId, interviewQuestions: { questions: ['Pergunta 1', 'Pergunta 2'] } });
    mocked.audioDurationSeconds.mockResolvedValue(3);
    mocked.answerFindToArray.mockResolvedValue([]);
    mocked.answerFindOne.mockImplementation(async (filter: Filter) => {
      if (!stored || (filter.attemptId && !stored.attemptId.equals(filter.attemptId)) ||
        (filter.questionIndex !== undefined && stored.questionIndex !== filter.questionIndex) ||
        (filter.status && stored.status !== filter.status)) return null;
      if (filter.createdAt instanceof Date && stored.createdAt.getTime() !== filter.createdAt.getTime()) return null;
      if (filter.createdAt && !(filter.createdAt instanceof Date)) {
        const { $lte, $lt, $gte } = filter.createdAt;
        if (($lte && stored.createdAt > $lte) || ($lt && stored.createdAt >= $lt) || ($gte && stored.createdAt < $gte)) return null;
      }
      if (filter.expiresAt?.$gt && stored.expiresAt <= filter.expiresAt.$gt) return null;
      return { ...stored };
    });
    mocked.answerInsertOne.mockImplementation(async (claim: DefenseAnswerDoc) => {
      if (stored) throw new MongoServerError({ ok: 0, code: 11000, errmsg: 'duplicate key' });
      stored = { ...claim };
      return { insertedId: claim._id };
    });
    mocked.answerUpdateOne.mockImplementation(async (filter: Filter, update: { $set: Partial<DefenseAnswerDoc>; $unset?: { transcript: string } }) => {
      if (!stored || (filter._id && !stored._id.equals(filter._id)) ||
        (filter.status && stored.status !== filter.status) ||
        (filter.createdAt instanceof Date && stored.createdAt.getTime() !== filter.createdAt.getTime())) return { matchedCount: 0 };
      stored = { ...stored, ...update.$set };
      if (update.$unset) delete stored.transcript;
      return { matchedCount: 1 };
    });
    mocked.answerDeleteOne.mockImplementation(async (filter: Filter) => {
      if (stored && filter._id?.equals(stored._id) && filter.status === stored.status &&
        filter.createdAt instanceof Date && filter.createdAt.getTime() === stored.createdAt.getTime()) stored = null;
      return { deletedCount: stored ? 0 : 1 };
    });
    mocked.attemptUpdateOne.mockImplementation(async () => { marked++; return { matchedCount: 1 }; });
    vi.stubEnv('OPENAI_API_KEY', 'test-key');
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ text: transcript }) })));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('retoma uma claim órfã depois do prazo curto, sem esperar o TTL de sete dias', async () => {
    stored = { _id: new ObjectId(), attemptId, submissionId, userId, questionIndex: 0,
      status: 'processing', createdAt: new Date(Date.now() - TRANSCRIPTION_PROCESSING_LEASE_MS - 1),
      expiresAt: new Date(Date.now() + 6 * 86_400_000) };

    expect(await transcribeAnswer(session, attemptId.toHexString(), 0, 'audio/webm', new Uint8Array([1]))).toBe(transcript);
    expect(stored?.status).toBe('complete');
    expect(stored?.transcript).toBe(transcript);
    expect(marked).toBe(1);
  });

  it('só uma das chamadas simultâneas assume a claim órfã', async () => {
    stored = { _id: new ObjectId(), attemptId, submissionId, userId, questionIndex: 0,
      status: 'processing', createdAt: new Date(Date.now() - TRANSCRIPTION_PROCESSING_LEASE_MS - 1),
      expiresAt: new Date(Date.now() + 6 * 86_400_000) };

    const results = await Promise.allSettled([0, 1].map(() =>
      transcribeAnswer(session, attemptId.toHexString(), 0, 'audio/webm', new Uint8Array([1]))));
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter(result => result.status === 'rejected')).toHaveLength(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(stored?.transcript).toBe(transcript);
    expect(marked).toBe(1);
  });

  it('defenseProgress valida consentimento/perguntas, sincroniza índices e trata defesa reaberta', async () => {
    mocked.hasConsent.mockReturnValueOnce(false);
    await expect(defenseProgress(session, attemptId.toHexString())).rejects.toThrow(/Aceite o termo/);

    mocked.submissionNext.mockResolvedValueOnce(null);
    await expect(defenseProgress(session, attemptId.toHexString())).rejects.toThrow(/ainda não foram geradas/);

    // Sem índices anteriores e resposta completa sem transcript
    mocked.getOwnAttempt.mockResolvedValueOnce({
      _id: attemptId, userId, trackId: 'data-engineer', state: 'submitted', submittedAt: new Date(),
      consent: {}, defenseAnsweredIndices: undefined, defenseReopenedAt: new Date(),
    } as unknown as AttemptDoc);
    mocked.answerFindToArray.mockResolvedValueOnce([{ questionIndex: 0, transcript: undefined }]);
    const prog1 = await defenseProgress(session, attemptId.toHexString());
    expect(prog1.completed).toEqual([0]);
    expect(prog1.transcripts).toEqual([{ questionIndex: 0, transcript: '' }]);
    expect(marked).toBe(1);

    // Já sincronizado -> não chama attemptUpdateOne
    mocked.getOwnAttempt.mockResolvedValueOnce({
      _id: attemptId, userId, trackId: 'data-engineer', state: 'submitted', submittedAt: new Date(),
      consent: {}, defenseAnsweredIndices: [0],
    } as unknown as AttemptDoc);
    mocked.answerFindToArray.mockResolvedValueOnce([{ questionIndex: 0, transcript: 'ok' }]);
    const prog2 = await defenseProgress(session, attemptId.toHexString());
    expect(prog2.completed).toEqual([0]);
    expect(marked).toBe(1);
  });

  it('transcribeAnswer cobre validações de tamanho, consentimento, índice 2, já respondida, duração, reabertura e erros', async () => {
    await expect(transcribeAnswer(session, attemptId.toHexString(), 0, 'audio/webm', new Uint8Array([]))).rejects.toThrow(/vazio/);
    await expect(transcribeAnswer(session, attemptId.toHexString(), 0, 'audio/webm', new Uint8Array(MAX_AUDIO_BYTES + 1))).rejects.toThrow(/grande demais/);

    mocked.hasConsent.mockReturnValueOnce(false);
    await expect(transcribeAnswer(session, attemptId.toHexString(), 0, 'audio/webm', new Uint8Array([1]))).rejects.toThrow(/Aceite o termo/);

    // Índice 2 sem followup ou sem 0 e 1 respondidos
    await expect(transcribeAnswer(session, attemptId.toHexString(), 2, 'audio/webm', new Uint8Array([1]))).rejects.toThrow(/respostas anteriores faltam/);

    // Já marcada como respondida
    mocked.getOwnAttempt.mockResolvedValueOnce({
      _id: attemptId, userId, trackId: 'data-engineer', state: 'submitted', submittedAt: new Date(),
      consent: {}, defenseAnsweredIndices: [0],
    } as unknown as AttemptDoc);
    await expect(transcribeAnswer(session, attemptId.toHexString(), 0, 'audio/webm', new Uint8Array([1]))).rejects.toThrow(/já foi respondida/);

    // Já salva como complete -> sincroniza índice e retorna
    stored = { _id: new ObjectId(), attemptId, submissionId, userId, questionIndex: 0,
      status: 'complete', transcript: 'já pronta', createdAt: new Date(), expiresAt: new Date(Date.now() + 86_400_000) };
    expect(await transcribeAnswer(session, attemptId.toHexString(), 0, 'audio/webm', new Uint8Array([1]))).toBe('já pronta');
    stored = null;

    // Duração acima de 75s
    mocked.audioDurationSeconds.mockResolvedValueOnce(80);
    await expect(transcribeAnswer(session, attemptId.toHexString(), 0, 'audio/webm', new Uint8Array([1]))).rejects.toThrow(/75 segundos/);

    // Defesa reaberta substitui resposta anterior (sucesso e falha de corrida)
    const reopen = new Date();
    mocked.getOwnAttempt.mockResolvedValue({
      _id: attemptId, userId, trackId: 'data-engineer', state: 'submitted', submittedAt: new Date(),
      consent: {}, defenseAnsweredIndices: [], defenseReopenedAt: reopen,
    } as unknown as AttemptDoc);
    stored = { _id: new ObjectId(), attemptId, submissionId, userId, questionIndex: 0,
      status: 'complete', transcript: 'antiga', createdAt: new Date(reopen.getTime() - 1000), expiresAt: new Date(Date.now() + 86_400_000) };
    expect(await transcribeAnswer(session, attemptId.toHexString(), 0, 'audio/webm', new Uint8Array([1]))).toBe(transcript);

    // Substituição falha (matchedCount 0)
    stored = { _id: new ObjectId(), attemptId, submissionId, userId, questionIndex: 0,
      status: 'complete', transcript: 'antiga', createdAt: new Date(reopen.getTime() - 1000), expiresAt: new Date(Date.now() + 86_400_000) };
    mocked.answerUpdateOne.mockResolvedValueOnce({ matchedCount: 0 });
    await expect(transcribeAnswer(session, attemptId.toHexString(), 0, 'audio/webm', new Uint8Array([1]))).rejects.toThrow(/sendo processada/);

    // 11000 com resposta já concluída por outra chamada (com defenseReopenedAt)
    stored = null;
    mocked.answerInsertOne.mockRejectedValueOnce(new MongoServerError({ ok: 0, code: 11000, errmsg: 'dup' }));
    mocked.answerFindOne
      .mockResolvedValueOnce(null) // saved
      .mockResolvedValueOnce(null) // prior
      .mockResolvedValueOnce(null) // stale
      .mockResolvedValueOnce({ _id: new ObjectId(), transcript: 'concorrente' }); // completed
    expect(await transcribeAnswer(session, attemptId.toHexString(), 0, 'audio/webm', new Uint8Array([1]))).toBe('concorrente');

    // Erro não-11000 no insertOne propaga
    mocked.answerInsertOne.mockRejectedValueOnce(new Error('falha insert'));
    await expect(transcribeAnswer(session, attemptId.toHexString(), 0, 'audio/webm', new Uint8Array([1]))).rejects.toThrow('falha insert');

    // Sem OPENAI_API_KEY
    vi.stubEnv('OPENAI_API_KEY', '');
    await expect(transcribeAnswer(session, attemptId.toHexString(), 0, 'audio/webm', new Uint8Array([1]))).rejects.toThrow(/não configurada/);
    vi.stubEnv('OPENAI_API_KEY', 'test-key');

    // HTTP error na API de transcrição
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 500 })));
    await expect(transcribeAnswer(session, attemptId.toHexString(), 0, 'audio/webm', new Uint8Array([1]))).rejects.toThrow(/500/);

    // Texto sem fala reconhecível
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ text: '...' }) })));
    await expect(transcribeAnswer(session, attemptId.toHexString(), 0, 'audio/webm', new Uint8Array([1]))).rejects.toThrow(/Nenhuma fala/);

    // Claim expirada antes de salvar complete (matchedCount 0)
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ text: transcript }) })));
    mocked.answerUpdateOne.mockResolvedValueOnce({ matchedCount: 0 });
    await expect(transcribeAnswer(session, attemptId.toHexString(), 0, 'audio/webm', new Uint8Array([1]))).rejects.toThrow(/expirou/);

    // Índice 2 com followup válido e [0, 1] respondidos
    mocked.getOwnAttempt.mockResolvedValueOnce({
      _id: attemptId, userId, trackId: 'data-engineer', state: 'submitted', submittedAt: new Date(),
      consent: {}, defenseAnsweredIndices: [0, 1],
    } as unknown as AttemptDoc);
    mocked.submissionNext.mockResolvedValueOnce({
      _id: submissionId,
      interviewQuestions: { questions: ['P1', 'P2'] },
      followupQuestion: { questionId: 'acompanhamento', text: 'F?', quote: 'q', deliveryQuote: 'd' },
    });
    expect(await transcribeAnswer(session, attemptId.toHexString(), 2, 'audio/ogg', new Uint8Array([1]))).toBe(transcript);
  });
});
