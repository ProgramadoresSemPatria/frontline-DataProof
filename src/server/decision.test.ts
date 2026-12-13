import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MongoServerError, ObjectId } from 'mongodb';
import type { AttemptDoc, DecisionDoc, SubmissionDoc } from './db';
import type { Session } from './session';

vi.mock('server-only', () => ({}));

const mocked = vi.hoisted(() => ({
  db: vi.fn(),
  getOwnAttempt: vi.fn(),
  getFrontBAttemptContext: vi.fn(),
  PolicyError: class PolicyError extends Error {},
  submissionNext: vi.fn(),
  decisionsFindOne: vi.fn(),
  decisionsUpdateOne: vi.fn(),
  eventsToArray: vi.fn(),
  issue: vi.fn(),
  advance: vi.fn(),
}));
vi.mock('./credential', () => ({ issueCredentialAutomatically: mocked.issue }));
vi.mock('./attempt-state', () => ({ advanceAttemptState: mocked.advance }));

vi.mock('./db', () => ({
  db: mocked.db,
  col: {
    submissions: () => ({ find: () => ({ sort: () => ({ limit: () => ({ next: mocked.submissionNext }) }) }) }),
    decisions: () => ({ findOne: mocked.decisionsFindOne, updateOne: mocked.decisionsUpdateOne }),
    integrityEvents: () => ({ find: () => ({ sort: () => ({ toArray: mocked.eventsToArray }) }) }),
  },
}));
vi.mock('./learning', () => ({ getOwnAttempt: mocked.getOwnAttempt, PolicyError: mocked.PolicyError }));
vi.mock('./front-b-attempt-context', () => ({ getFrontBAttemptContext: mocked.getFrontBAttemptContext }));

import {
  decideAttempt,
  DecisionPendingError,
  finalizeDecisionWhenReady,
  getAttemptDecision,
  getDefenseReadiness,
} from './decision';

const userId = new ObjectId();
const attemptId = new ObjectId();
const submissionId = new ObjectId();
const session: Session = { userId, role: 'student', name: 'Aluna' };

const baseAttempt = (overrides: Partial<AttemptDoc> = {}): AttemptDoc => ({
  _id: attemptId, userId, trackId: 'data-engineer', trackVersion: 1,
  state: 'submitted', active: false, submittedAt: new Date(),
  createdAt: new Date(), updatedAt: new Date(),
  ...overrides,
});

const baseSubmission = (overrides: Partial<SubmissionDoc> = {}): SubmissionDoc => ({
  _id: submissionId, attemptId, userId, sizes: {}, evaluatorVersion: 'v1', createdAt: new Date(),
  source: 'csv',
  evaluation: { criteria: [], functionality: 0.9, critical: [] },
  qualityAssessment: { normalized: 0.8, evaluatorVersion: 'q1' },
  defenseEvaluation: { criteria: [], points: 14, model: 'm', promptVersion: 'p', evaluatedAt: new Date() },
  ...overrides,
} as SubmissionDoc);

describe('decisão final da tentativa no servidor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.db.mockResolvedValue({});
    mocked.getOwnAttempt.mockResolvedValue(baseAttempt());
    mocked.submissionNext.mockResolvedValue(baseSubmission());
    mocked.decisionsFindOne.mockResolvedValue(null);
    mocked.decisionsUpdateOne.mockResolvedValue({ matchedCount: 1 });
    mocked.eventsToArray.mockResolvedValue([]);
  });

  const examWithA1: NonNullable<AttemptDoc['privateExam']> = {
    schemaVersion: 1, profile: 'data-engineer', questionBankVersion: 'v1',
    questions: [{ id: 'a1', kind: 'analysis', prompt: 'A1', points: 2, parameterValues: {},
      options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], correctOptionId: 'a', wrongAnswerPenalty: 1 / 3,
      rubric: { version: 'r1', criteria: [{ id: 'c', description: 'C', maxPoints: 2 }] } }],
  };

  it('getDefenseReadiness distingue pending, evaluated e missing_material', async () => {
    for (const trackId of ['full-stack', 'ai-engineer'] as const) {
      mocked.submissionNext.mockResolvedValueOnce(baseSubmission());
      expect(await getDefenseReadiness(baseAttempt({ trackId }))).toBe('evaluated');
    }

    mocked.submissionNext.mockResolvedValueOnce(baseSubmission());
    expect(await getDefenseReadiness(baseAttempt())).toBe('evaluated');

    mocked.submissionNext.mockResolvedValueOnce({ _id: submissionId, excerpts: [{ file: 'a', text: 'x' }] });
    expect(await getDefenseReadiness(baseAttempt())).toBe('pending');

    mocked.submissionNext.mockResolvedValueOnce(null);
    expect(await getDefenseReadiness(baseAttempt({
      privateExam: examWithA1,
      candidateAnswers: [
        { kind: 'analysis', questionId: 'a1', selectedOptionId: 'a', justification: '' },
        { kind: 'practice', questionId: 'p1', code: 'x = 1' },
      ] as unknown as AttemptDoc['candidateAnswers'],
    }))).toBe('missing_material');

    mocked.submissionNext.mockResolvedValueOnce(null);
    expect(await getDefenseReadiness(baseAttempt({
      privateExam: examWithA1,
      candidateAnswers: [{ kind: 'analysis', questionId: 'a1', selectedOptionId: 'a', justification: 'Removi duplicatas pela chave.' }],
    }))).toBe('pending');

    // Sem código: as justificativas de análise bastam como material da entrevista.
    mocked.submissionNext.mockResolvedValueOnce(null);
    expect(await getDefenseReadiness(baseAttempt({ trackId: 'ai-engineer',
      privateExam: { schemaVersion: 1, profile: 'ai-engineer', questionBankVersion: 'v1', questions: [] },
      candidateAnswers: [{ kind: 'analysis', questionId: 'a1', selectedOptionId: 'a', justification: 'Citei o trecho do documento recuperado.' }],
    }))).toBe('pending');
  });

  it('decideAttempt valida dono, estado, defesa, correção A7 e persiste decisão idempotente', async () => {
    mocked.getOwnAttempt.mockResolvedValueOnce(baseAttempt({ userId: new ObjectId() }));
    await expect(decideAttempt(session, attemptId.toHexString())).rejects.toThrow(/própria tentativa/);

    const existing = { _id: new ObjectId(), attemptId, decision: { outcome: 'reprovar' }, score: { passed: false } } as unknown as DecisionDoc;
    mocked.decisionsFindOne.mockResolvedValueOnce(existing);
    expect(await decideAttempt(session, attemptId.toHexString())).toBe(existing);

    mocked.getOwnAttempt.mockResolvedValueOnce(baseAttempt({ state: 'in_progress', submittedAt: undefined }));
    await expect(decideAttempt(session, attemptId.toHexString())).rejects.toThrow(/Envie a prova final/);

    mocked.submissionNext.mockResolvedValueOnce(null);
    await expect(decideAttempt(session, attemptId.toHexString())).rejects.toThrow(/Conclua a entrevista/);

    // Fluxo exam (via privateExam + candidateAnswers) com correção pending, error e completed
    mocked.getOwnAttempt.mockResolvedValueOnce(baseAttempt({
      privateExam: { schemaVersion: 1, profile: 'data-engineer', questionBankVersion: 'v1', questions: [] },
      candidateAnswers: [],
    }));
    mocked.submissionNext.mockResolvedValueOnce(baseSubmission({ source: 'csv' }));
    mocked.getFrontBAttemptContext.mockResolvedValueOnce({ correction: { status: 'pending' } });
    await expect(decideAttempt(session, attemptId.toHexString())).rejects.toBeInstanceOf(DecisionPendingError);

    // Tentativa antiga só com envio de CSV, sem prova final: não há nota sem as questões de análise
    mocked.submissionNext.mockResolvedValue(baseSubmission({ source: 'exam', interviewCriteria: [] } as Partial<SubmissionDoc>));
    await expect(decideAttempt(session, attemptId.toHexString())).rejects.toThrow(/não tem prova final/);

    mocked.getOwnAttempt.mockResolvedValue(baseAttempt({
      privateExam: { schemaVersion: 1, profile: 'data-engineer', questionBankVersion: 'v1', questions: [] },
      candidateAnswers: [],
    }));
    mocked.getFrontBAttemptContext.mockResolvedValueOnce({ correction: { status: 'error' } });
    await expect(decideAttempt(session, attemptId.toHexString())).rejects.toThrow(/ainda não foi concluída/);

    const savedDoc = { _id: new ObjectId(), attemptId, decision: { outcome: 'aprovar' }, score: { passed: true } } as unknown as DecisionDoc;
    mocked.getFrontBAttemptContext.mockResolvedValueOnce({
      correction: { status: 'completed', grade: { functionalityPoints: 45, promptVersion: 'a7-v2' } },
    });
    mocked.decisionsFindOne.mockResolvedValueOnce(null).mockResolvedValueOnce(savedDoc);
    expect(await decideAttempt(session, attemptId.toHexString())).toBe(savedDoc);

    // Nota das questões de análise inválida -> readyScore falha sem inventar nota
    mocked.getFrontBAttemptContext.mockResolvedValueOnce({ correction: { status: 'completed', grade: { functionalityPoints: Number.NaN } } });
    await expect(decideAttempt(session, attemptId.toHexString())).rejects.toThrow(/questões de análise/);

    // saveDecision: corrida 11000 ignorada, erro não-11000 propaga, findOne null lança Error
    mocked.submissionNext.mockResolvedValue(baseSubmission());
    mocked.getFrontBAttemptContext.mockResolvedValue({ correction: { status: 'completed', grade: { functionalityPoints: 45 } } });
    mocked.decisionsUpdateOne.mockRejectedValueOnce(new MongoServerError({ message: 'dup', code: 11000 }));
    mocked.decisionsFindOne.mockResolvedValueOnce(null).mockResolvedValueOnce(savedDoc);
    expect(await decideAttempt(session, attemptId.toHexString())).toBe(savedDoc);

    mocked.decisionsUpdateOne.mockRejectedValueOnce(new Error('erro db'));
    await expect(decideAttempt(session, attemptId.toHexString())).rejects.toThrow('erro db');

    mocked.decisionsFindOne.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    await expect(decideAttempt(session, attemptId.toHexString())).rejects.toThrow(/não foi persistida/);
  });

  it('finalizeDecisionWhenReady ignora PolicyError, propaga erros reais e getAttemptDecision lê decisão', async () => {
    mocked.submissionNext.mockResolvedValueOnce(null);
    await expect(finalizeDecisionWhenReady(session, attemptId.toHexString())).resolves.toBeUndefined();

    mocked.getOwnAttempt.mockRejectedValueOnce(new Error('falha inesperada'));
    await expect(finalizeDecisionWhenReady(session, attemptId.toHexString())).rejects.toThrow('falha inesperada');

    const savedDoc = { _id: new ObjectId(), attemptId } as DecisionDoc;
    mocked.decisionsFindOne.mockResolvedValueOnce(savedDoc);
    expect(await getAttemptDecision(session, attemptId.toHexString())).toBe(savedDoc);
  });
});

const decision = (outcome: string, passed: boolean) =>
  ({ _id: new ObjectId(), attemptId, userId, decision: { outcome }, score: { passed } });

describe('emissão automática a partir da decisão', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.db.mockResolvedValue({});
    mocked.getOwnAttempt.mockResolvedValue(baseAttempt());
  });

  it('decisão aprovada com nota suficiente dispara a emissão', async () => {
    const approved = decision('aprovar', true);
    mocked.decisionsFindOne.mockResolvedValue(approved);
    await expect(decideAttempt(session, String(attemptId))).resolves.toBe(approved);
    expect(mocked.issue).toHaveBeenCalledWith(attemptId);
  });

  it('reprovação, anulação ou nota insuficiente não emitem', async () => {
    for (const record of [decision('reprovar', false), decision('anular', true), decision('aprovar', false)]) {
      mocked.decisionsFindOne.mockResolvedValueOnce(record);
      await decideAttempt(session, String(attemptId));
    }
    expect(mocked.issue).not.toHaveBeenCalled();
  });

  it('a decisão move a tentativa enviada para o estado final antes de emitir', async () => {
    const order: string[] = [];
    mocked.advance.mockImplementation(async () => { order.push('estado'); return true; });
    mocked.issue.mockImplementation(async () => { order.push('emissão'); return null; });
    for (const [outcome, passed, state] of [['aprovar', true, 'approved'], ['reprovar', false, 'failed'], ['anular', true, 'awaiting_review']] as const) {
      mocked.decisionsFindOne.mockResolvedValueOnce(decision(outcome, passed));
      await decideAttempt(session, String(attemptId));
      expect(mocked.advance).toHaveBeenLastCalledWith({}, attemptId, ['submitted'], state);
    }
    expect(order).toEqual(['estado', 'emissão', 'estado', 'estado']);
  });
});
