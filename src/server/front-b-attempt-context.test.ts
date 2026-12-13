import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import { parseInterviewQuestions } from '@/domain/decision';
import type { GradedCorrection } from '@/domain/ai-correction';
import type { CandidateAnswers } from '@/domain/contracts';
import type { GeneratedExam } from '@/domain/question-generator';
import type { AttemptDoc, AiCorrectionDoc, IntegrityEventDoc } from './db';
import { getFrontBAttemptContext } from './front-b-attempt-context';

vi.mock('server-only', () => ({}));
const mocked = vi.hoisted(() => ({
  db: vi.fn(),
  getOwnAttempt: vi.fn(),
  events: vi.fn(),
  correction: vi.fn(),
  PolicyError: class PolicyError extends Error {},
}));
vi.mock('./db', () => ({
  db: mocked.db,
  col: {
    integrityEvents: () => ({ find: mocked.events }),
    aiCorrections: () => ({ findOne: mocked.correction }),
  },
}));
vi.mock('./learning', () => ({ getOwnAttempt: mocked.getOwnAttempt, PolicyError: mocked.PolicyError }));

const userId = new ObjectId();
const attemptId = new ObjectId();
const submittedAt = new Date('2026-12-10T12:00:00.000Z');
const privateRubric = { version: 'rubrica-v1', criteria: [{ id: 'reasoning', description: 'Justifique com {{metric}}', maxPoints: 10 }] };
const privateExam = {
  schemaVersion: 1 as const,
  profile: 'data-engineer' as const,
  questionBankVersion: 'de-v1',
  questions: [{
    id: 'analysis-1', kind: 'analysis' as const, prompt: 'Qual opção?', points: 20,
    parameterValues: { metric: 'orders' }, rubric: privateRubric,
    options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], correctOptionId: 'b', wrongAnswerPenalty: 0.3,
  }],
};
const answers = [{ kind: 'analysis' as const, questionId: 'analysis-1', selectedOptionId: 'b', justification: 'Porque os dados mostram isso.' }];
const session = { userId, role: 'student' as const, name: 'Candidate' };

function submittedAttempt(overrides: Partial<AttemptDoc> = {}): AttemptDoc {
  return {
    _id: attemptId, userId, trackId: 'data-engineer', trackVersion: 1, state: 'submitted', active: false,
    createdAt: submittedAt, updatedAt: submittedAt, submittedAt, privateExam, candidateAnswers: answers,
    ...overrides,
  };
}

describe('contrato interno A10 com a Frente B', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.db.mockResolvedValue({});
    mocked.getOwnAttempt.mockResolvedValue(submittedAttempt());
    mocked.events.mockReturnValue({
      sort: () => ({ toArray: async () => [
        { at: submittedAt, evidence: JSON.stringify({ language: 'python', status: 'concluida', passed: 2, total: 3 }) },
        { at: submittedAt, evidence: '{malformed' },
        { at: submittedAt, evidence: JSON.stringify({ language: 'python', status: 'concluida', passed: 4, total: 2 }) },
      ] satisfies Partial<IntegrityEventDoc>[] }),
    });
    mocked.correction.mockResolvedValue({
      _id: attemptId, userId, status: 'completed', model: 'test-model', promptVersion: 'a7-test',
      grade: {
        analysis: [], manipulation: { detected: false, evidence: '' }, functionalityPoints: 45,
        promptVersion: 'a7-test', model: 'test-model', questionBankVersion: 'de-v1', rubricVersions: {},
      }, createdAt: submittedAt, updatedAt: submittedAt,
    } satisfies AiCorrectionDoc);
  });

  it('expõe questões públicas, respostas e correção, sem campos privados', async () => {
    const context = await getFrontBAttemptContext(session, attemptId.toHexString());

    expect(context.contractVersion).toBe('front-b-attempt-v2');
    expect(context.exam.questions[0]).toEqual({ id: 'analysis-1', kind: 'analysis', prompt: 'Qual opção?', points: 20,
      options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }] });
    expect(context.answers).toEqual(answers);
    expect(context).not.toHaveProperty('executions');
    expect(context.correction).toMatchObject({ status: 'completed', grade: { functionalityPoints: 45 } });
    expect(context.interviewSource).toEqual({
      excerpts: [{ file: 'analysis-1.txt', text: 'b\nPorque os dados mostram isso.' }], criteria: [],
    });
    expect(parseInterviewQuestions({ questions: [
      { questionId: 'q1', text: 'Por que escolheu essa análise?', quote: 'Porque os dados' },
      { questionId: 'q2', text: 'Que outra conclusão seria possível?', quote: 'dados mostram isso' },
    ] }, context.interviewSource).questions).toHaveLength(2);
    expect(() => parseInterviewQuestions({ questions: [
      { questionId: 'q1', text: 'Por que escolheu essa análise?', quote: 'trecho inventado' },
      { questionId: 'q2', text: 'Que outra conclusão seria possível?', quote: 'dados mostram isso' },
    ] }, context.interviewSource)).toThrow('não consta da entrega');

    const serialized = JSON.stringify(context);
    for (const privateField of ['correctOptionId', 'qualityRubric', 'parameterValues', 'rubric']) {
      expect(serialized).not.toContain(`"${privateField}"`);
    }
  });

  it('recusa tentativa ainda não enviada e não devolve dados de outra conta', async () => {
    mocked.getOwnAttempt.mockResolvedValueOnce(submittedAttempt({ state: 'in_progress', submittedAt: undefined }));
    await expect(getFrontBAttemptContext(session, attemptId.toHexString())).rejects.toThrow('tentativa enviada');

    mocked.getOwnAttempt.mockResolvedValueOnce(submittedAttempt({ userId: new ObjectId() }));
    await expect(getFrontBAttemptContext(session, attemptId.toHexString())).rejects.toThrow('não pertence');
  });

  it('aceita as demais trilhas A9, ignora prática antiga e marca correção A7 ausente sem inventar nota', async () => {
    mocked.getOwnAttempt.mockResolvedValueOnce(submittedAttempt({
      trackId: 'full-stack',
      privateExam: { ...privateExam, profile: 'full-stack', questionBankVersion: 'fs-v1',
        questions: [...privateExam.questions, { id: 'practice-1', kind: 'practice', prompt: 'Implemente solve.' }] } as unknown as AttemptDoc['privateExam'],
      candidateAnswers: [...answers, { kind: 'practice', questionId: 'practice-1', code: 'function solve() {}' }] as unknown as AttemptDoc['candidateAnswers'],
    }));
    mocked.correction.mockResolvedValueOnce(null);

    const context = await getFrontBAttemptContext(session, attemptId.toHexString());

    expect(context.attempt.trackId).toBe('full-stack');
    expect(context.exam.questions.map((question) => question.id)).toEqual(['analysis-1']);
    expect(context.correction).toEqual({ status: 'not_requested' });
    expect(context.interviewSource.excerpts.map((excerpt) => excerpt.file)).toEqual(['analysis-1.txt']);
    expect(JSON.stringify(context)).not.toContain('function solve');
  });

  it('cobre critérios de análise, dados antigos de código, status pending/error e tentativa sem prova/respostas', async () => {
    mocked.getOwnAttempt.mockResolvedValueOnce(submittedAttempt({ privateExam: undefined }));
    await expect(getFrontBAttemptContext(session, attemptId.toHexString())).rejects.toThrow('não tem prova ou respostas');

    mocked.correction.mockResolvedValueOnce({
      _id: attemptId, userId, status: 'pending', model: 'm', promptVersion: 'p',
      createdAt: submittedAt, updatedAt: submittedAt,
    } satisfies AiCorrectionDoc);
    const pendingCtx = await getFrontBAttemptContext(session, attemptId.toHexString());
    expect(pendingCtx).not.toHaveProperty('executions');
    expect(pendingCtx.correction).toEqual({ status: 'pending' });

    mocked.correction.mockResolvedValueOnce({
      _id: attemptId, userId, status: 'error', model: 'm', promptVersion: 'p',
      createdAt: submittedAt, updatedAt: submittedAt,
    } satisfies AiCorrectionDoc);
    const errorCtx = await getFrontBAttemptContext(session, attemptId.toHexString());
    expect(errorCtx.correction).toEqual({ status: 'error' });

    // Tentativa antiga: questão, resposta e nota de código são ignoradas; só a análise vira critério
    const mixedExam = {
      ...privateExam,
      questions: [
        privateExam.questions[0],
        {
          id: 'practice-1', kind: 'practice' as const, language: 'python' as const, prompt: 'P1', points: 10,
          parameterValues: {}, rubric: privateRubric, visibleExamples: [
            { id: 'e1', description: 'E1', input: '1', expectedOutput: '1' },
            { id: 'e2', description: 'E2', input: '2', expectedOutput: '2' },
          ],
        },
      ],
    } as unknown as GeneratedExam;
    mocked.getOwnAttempt.mockResolvedValueOnce(submittedAttempt({
      privateExam: mixedExam,
      candidateAnswers: [
        { kind: 'analysis', questionId: 'analysis-1', selectedOptionId: null, justification: '   ' },
        { kind: 'practice', questionId: 'practice-1', code: '   ' },
      ] as unknown as CandidateAnswers,
    }));
    mocked.correction.mockResolvedValueOnce({
      _id: attemptId, userId, status: 'completed', model: 'm', promptVersion: 'p',
      grade: {
        practice: [{ questionId: 'practice-1', criteria: [{ id: 'c1', points: 5, justification: 'ok', evidenceLine: 1, evidence: 'ev1' }] }],
        quality: { criteria: [{ id: 'q1', points: 5, justification: 'ok', evidenceLine: 1, evidence: 'evq' }] },
        analysis: [
          { questionId: 'analysis-1', coherent: true, justification: 'justificativa fallback', evidence: '' },
        ],
        manipulation: { detected: false, evidence: '' },
        analysisPoints: 0, practicePoints: 10, qualityPoints: 5, functionalityPoints: 10,
        promptVersion: 'p', model: 'm', questionBankVersion: 'de-v1', rubricVersions: {},
      } as unknown as GradedCorrection,
      createdAt: submittedAt, updatedAt: submittedAt,
    } satisfies AiCorrectionDoc);
    const fullCtx = await getFrontBAttemptContext(session, attemptId.toHexString());
    expect(fullCtx.interviewSource.excerpts).toEqual([]);
    expect(fullCtx.interviewSource.criteria).toEqual([
      { id: 'analysis:analysis-1', label: 'Justificativa de análise', evidence: 'justificativa fallback' },
    ]);
  });
});
