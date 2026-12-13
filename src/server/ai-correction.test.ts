import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MongoServerError, ObjectId } from 'mongodb';
import type { AttemptDoc, AiCorrectionDoc } from './db';

vi.mock('server-only', () => ({}));

const mocked = vi.hoisted(() => ({
  db: vi.fn(),
  env: vi.fn(),
  attemptsFindOne: vi.fn(),
  correctionsFindOne: vi.fn(),
  correctionsInsertOne: vi.fn(),
  correctionsUpdateOne: vi.fn(),
  budgetUpdateOne: vi.fn(),
  requestAiCorrection: vi.fn(),
  loadDeBank: vi.fn(),
  loadProfileBank: vi.fn(),
}));

vi.mock('./db', () => ({
  db: mocked.db,
  col: {
    attempts: () => ({ findOne: mocked.attemptsFindOne }),
    aiCorrections: () => ({
      findOne: mocked.correctionsFindOne,
      insertOne: mocked.correctionsInsertOne,
      updateOne: mocked.correctionsUpdateOne,
    }),
    aiBudget: () => ({ updateOne: mocked.budgetUpdateOne }),
  },
}));
vi.mock('./env', () => ({ env: mocked.env }));
vi.mock('./ai-grading', () => ({
  AI_MODEL: 'gpt-4.1-mini',
  aiPromptVersion: () => 'a7-de-v2',
  requestAiCorrection: mocked.requestAiCorrection,
}));
vi.mock('./data-engineer-question-bank', () => ({ loadDataEngineerQuestionBank: mocked.loadDeBank }));
vi.mock('./profile-question-bank', () => ({ loadProfileQuestionBank: mocked.loadProfileBank }));

import { correctSubmittedAttempt, getAiCorrection } from './ai-correction';

const attemptId = new ObjectId();
const userId = new ObjectId();
const qualityRubric = { version: 'q1', criteria: [{ id: 'c1', description: 'C1', maxPoints: 15 }] };
const baseAttempt = (overrides: Partial<AttemptDoc> = {}): AttemptDoc => ({
  _id: attemptId, userId, trackId: 'data-engineer', trackVersion: 1, state: 'submitted', active: false,
  createdAt: new Date(), updatedAt: new Date(),
  privateExam: { schemaVersion: 1, profile: 'data-engineer', questionBankVersion: 'b1', qualityRubric, questions: [] },
  candidateAnswers: [],
  ...overrides,
});

describe('orquestração de correção A7 no servidor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.db.mockResolvedValue({});
    mocked.env.mockReturnValue({ OPENAI_API_KEY: 'sk-test' });
    mocked.attemptsFindOne.mockResolvedValue(baseAttempt());
    mocked.correctionsFindOne.mockResolvedValue(null);
    mocked.correctionsInsertOne.mockResolvedValue({ insertedId: attemptId });
    mocked.correctionsUpdateOne.mockResolvedValue({ matchedCount: 1 });
    mocked.budgetUpdateOne.mockResolvedValue({ matchedCount: 1 });
    mocked.requestAiCorrection.mockResolvedValue({ grade: { functionalityPoints: 50 }, usage: { inputTokens: 10, outputTokens: 5 } });
  });

  it('recusa tentativa sem prova/respostas ou com perfil divergente e retorna correção existente', async () => {
    mocked.attemptsFindOne.mockResolvedValueOnce(null);
    await expect(correctSubmittedAttempt(attemptId)).rejects.toThrow(/sem prova ou respostas/);

    mocked.attemptsFindOne.mockResolvedValueOnce(baseAttempt({
      privateExam: { schemaVersion: 1, profile: 'full-stack', questionBankVersion: 'b1', questions: [] },
    }));
    await expect(correctSubmittedAttempt(attemptId)).rejects.toThrow(/não corresponde à trilha/);

    const existing = { _id: attemptId, status: 'completed' } as AiCorrectionDoc;
    mocked.correctionsFindOne.mockResolvedValueOnce(existing);
    expect(await correctSubmittedAttempt(attemptId)).toBe(existing);
  });

  it('trata corrida no insertOne (11000) e propaga erros diferentes de 11000', async () => {
    const existing = { _id: attemptId, status: 'pending' } as AiCorrectionDoc;
    mocked.correctionsFindOne.mockResolvedValueOnce(null).mockResolvedValueOnce(existing);
    mocked.correctionsInsertOne.mockRejectedValueOnce(new MongoServerError({ message: 'dup', code: 11000 }));
    expect(await correctSubmittedAttempt(attemptId)).toBe(existing);

    mocked.correctionsInsertOne.mockRejectedValueOnce(new Error('erro de rede'));
    await expect(correctSubmittedAttempt(attemptId)).rejects.toThrow('erro de rede');
  });

  it('executa correção com sucesso, carrega rubrica de qualidade ausente e registra erro em falhas', async () => {
    const completed = { _id: attemptId, status: 'completed' } as AiCorrectionDoc;
    mocked.correctionsFindOne.mockResolvedValueOnce(null).mockResolvedValueOnce(completed);
    expect(await correctSubmittedAttempt(attemptId)).toBe(completed);
    expect(mocked.requestAiCorrection).toHaveBeenCalledTimes(1);

    // Sem qualityRubric na tentativa data-engineer -> carrega do banco DE
    mocked.attemptsFindOne.mockResolvedValueOnce(baseAttempt({
      privateExam: { schemaVersion: 1, profile: 'data-engineer', questionBankVersion: 'b1', questions: [] },
    }));
    mocked.loadDeBank.mockResolvedValueOnce({ version: 'b1', qualityRubric });
    mocked.correctionsFindOne.mockResolvedValueOnce(null).mockResolvedValueOnce(completed);
    await correctSubmittedAttempt(attemptId);
    expect(mocked.loadDeBank).toHaveBeenCalledTimes(1);

    // Sem qualityRubric na tentativa full-stack -> carrega do banco de perfil
    mocked.attemptsFindOne.mockResolvedValueOnce(baseAttempt({
      trackId: 'full-stack',
      privateExam: { schemaVersion: 1, profile: 'full-stack', questionBankVersion: 'fs-1', questions: [] },
    }));
    mocked.loadProfileBank.mockResolvedValueOnce({ version: 'fs-1', qualityRubric });
    mocked.correctionsFindOne.mockResolvedValueOnce(null).mockResolvedValueOnce(completed);
    await correctSubmittedAttempt(attemptId);
    expect(mocked.loadProfileBank).toHaveBeenCalledWith('full-stack');

    // Versão do banco divergente ou sem qualityRubric -> marca status error
    const errored = { _id: attemptId, status: 'error' } as AiCorrectionDoc;
    mocked.attemptsFindOne.mockResolvedValueOnce(baseAttempt({
      privateExam: { schemaVersion: 1, profile: 'data-engineer', questionBankVersion: 'b1', questions: [] },
    }));
    mocked.loadDeBank.mockResolvedValueOnce({ version: 'b2', qualityRubric });
    mocked.correctionsFindOne.mockResolvedValueOnce(null).mockResolvedValueOnce(errored);
    expect(await correctSubmittedAttempt(attemptId)).toBe(errored);

    mocked.attemptsFindOne.mockResolvedValueOnce(baseAttempt({
      privateExam: { schemaVersion: 1, profile: 'data-engineer', questionBankVersion: 'b1', questions: [] },
    }));
    mocked.loadDeBank.mockResolvedValueOnce({ version: 'b1', qualityRubric: undefined });
    mocked.correctionsFindOne.mockResolvedValueOnce(null).mockResolvedValueOnce(errored);
    expect(await correctSubmittedAttempt(attemptId)).toBe(errored);

    // Chave OpenAI ausente -> marca status error
    mocked.env.mockReturnValueOnce({ OPENAI_API_KEY: undefined });
    mocked.correctionsFindOne.mockResolvedValueOnce(null).mockResolvedValueOnce(errored);
    expect(await correctSubmittedAttempt(attemptId)).toBe(errored);

    // Limite de orçamento (11000) e erro não-11000 no reserveAiCall -> ambos viram status error
    mocked.budgetUpdateOne.mockRejectedValueOnce(new MongoServerError({ message: 'dup', code: 11000 }));
    mocked.correctionsFindOne.mockResolvedValueOnce(null).mockResolvedValueOnce(errored);
    expect(await correctSubmittedAttempt(attemptId)).toBe(errored);

    mocked.budgetUpdateOne.mockRejectedValueOnce(new Error('erro mongo'));
    mocked.correctionsFindOne.mockResolvedValueOnce(null).mockResolvedValueOnce(errored);
    expect(await correctSubmittedAttempt(attemptId)).toBe(errored);

    // getAiCorrection
    mocked.correctionsFindOne.mockResolvedValueOnce(completed);
    expect(await getAiCorrection(attemptId)).toBe(completed);
  });
});
