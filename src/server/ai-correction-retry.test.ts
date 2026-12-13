import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import { correctSubmittedAttempt } from './ai-correction';

vi.mock('server-only', () => ({}));

type Doc = Record<string, unknown> & { _id: unknown };
const store = vi.hoisted(() => ({ corrections: new Map<string, Record<string, unknown>>(), budget: 0, attempt: null as unknown, reopenedElsewhere: false }));
const api = vi.hoisted(() => ({ requestAiCorrection: vi.fn() }));

function matches(doc: Record<string, unknown>, filter: Record<string, unknown>) {
  return Object.entries(filter).every(([key, value]) => {
    if (value && typeof value === 'object' && '$in' in value) return (value.$in as unknown[]).includes(doc[key]);
    if (key === '_id') return String(doc._id) === String(value);
    return doc[key] === value;
  });
}

vi.mock('./db', () => ({
  db: async () => ({}),
  col: {
    attempts: () => ({ findOne: async () => store.attempt }),
    aiBudget: () => ({ updateOne: async () => { store.budget++; } }),
    aiCorrections: () => ({
      findOne: async (filter: Doc) => store.corrections.get(String(filter._id)) ?? null,
      insertOne: async (doc: Doc) => { store.corrections.set(String(doc._id), { ...doc }); },
      updateOne: async (filter: Doc, update: { $set: Record<string, unknown> }) => {
        const doc = store.corrections.get(String(filter._id));
        if (doc && matches(doc, filter)) Object.assign(doc, update.$set);
      },
      findOneAndUpdate: async (filter: Doc, update: { $set: Record<string, unknown> }) => {
        const doc = store.corrections.get(String(filter._id));
        // Simula outra chamada que reabriu e concluiu a correção entre a leitura e a reabertura.
        if (store.reopenedElsewhere && doc) Object.assign(doc, { status: 'completed', grade: { analysisPoints: 1 } });
        if (!doc || !matches(doc, filter)) return null;
        return Object.assign(doc, update.$set);
      },
    }),
  },
}));
vi.mock('./env', () => ({ env: () => ({ OPENAI_API_KEY: 'chave-de-teste' }) }));
vi.mock('./ai-grading', () => ({
  AI_MODEL: 'modelo-teste', aiPromptVersion: () => 'prompt-teste', requestAiCorrection: api.requestAiCorrection,
}));
vi.mock('./data-engineer-question-bank', () => ({ loadDataEngineerQuestionBank: vi.fn() }));
vi.mock('./profile-question-bank', () => ({ loadProfileQuestionBank: vi.fn() }));

const attemptId = new ObjectId();
const grade = { analysisPoints: 18, practicePoints: 25, qualityPoints: 12 };

beforeEach(() => {
  store.corrections.clear();
  store.budget = 0;
  store.reopenedElsewhere = false;
  store.attempt = {
    _id: attemptId, userId: new ObjectId(), trackId: 'fullstack', state: 'submitted',
    privateExam: { profile: 'fullstack', questionBankVersion: 'v1', qualityRubric: { criteria: [] } },
    candidateAnswers: { answers: [] },
  };
  api.requestAiCorrection.mockReset();
});

describe('correção por IA com falha de infraestrutura (F4)', () => {
  it('falha da API vira infra_failure e um novo processamento conclui com nota', async () => {
    api.requestAiCorrection.mockRejectedValueOnce(new Error('503 da API'));
    const failed = await correctSubmittedAttempt(attemptId);
    expect(failed.status).toBe('infra_failure');
    expect(failed.grade).toBeUndefined();

    api.requestAiCorrection.mockResolvedValueOnce({ grade, usage: { inputTokens: 1, outputTokens: 1 } });
    const retried = await correctSubmittedAttempt(attemptId);
    expect(retried.status).toBe('completed');
    expect(retried.grade).toEqual(grade);
    expect(api.requestAiCorrection).toHaveBeenCalledTimes(2);
  });

  it('não refaz nem recalcula uma correção já concluída', async () => {
    api.requestAiCorrection.mockResolvedValueOnce({ grade, usage: { inputTokens: 1, outputTokens: 1 } });
    await correctSubmittedAttempt(attemptId);
    const again = await correctSubmittedAttempt(attemptId);
    expect(again.status).toBe('completed');
    expect(api.requestAiCorrection).toHaveBeenCalledTimes(1);
    expect(store.budget).toBe(1);
  });

  it('reprocessa correção antiga gravada como error', async () => {
    store.corrections.set(String(attemptId), { _id: attemptId, status: 'error', createdAt: new Date(), updatedAt: new Date() });
    api.requestAiCorrection.mockResolvedValueOnce({ grade, usage: { inputTokens: 1, outputTokens: 1 } });
    expect((await correctSubmittedAttempt(attemptId)).status).toBe('completed');
  });

  it('não duplica correção que ainda está na fila', async () => {
    store.corrections.set(String(attemptId), { _id: attemptId, status: 'queued', createdAt: new Date(), updatedAt: new Date() });
    expect((await correctSubmittedAttempt(attemptId)).status).toBe('queued');
    expect(api.requestAiCorrection).not.toHaveBeenCalled();
  });

  it('não processa de novo quando outra chamada já reabriu a correção', async () => {
    store.corrections.set(String(attemptId), { _id: attemptId, status: 'infra_failure', createdAt: new Date(), updatedAt: new Date() });
    store.reopenedElsewhere = true;
    expect((await correctSubmittedAttempt(attemptId)).status).toBe('completed');
    expect(api.requestAiCorrection).not.toHaveBeenCalled();
  });
});
