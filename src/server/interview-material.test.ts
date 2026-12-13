import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MongoServerError, ObjectId } from 'mongodb';
import { CONSENT_VERSION } from '@/domain/integrity';
import { getInterviewQuestions, MissingDefenseMaterialError } from './interview';

vi.mock('server-only', () => ({}));
const reads = vi.hoisted(() => ({
  getOwnDefenseAttempt: vi.fn(),
  getFrontBAttemptContext: vi.fn(),
  attemptUpdateOne: vi.fn(),
  attemptFindOne: vi.fn(),
  submission: vi.fn(),
  saveSubmission: vi.fn(),
  submissionFindOne: vi.fn(),
  submissionFindOneAndUpdate: vi.fn(),
}));
vi.mock('./defense-attempt', () => ({ getOwnDefenseAttempt: reads.getOwnDefenseAttempt }));
vi.mock('./front-b-attempt-context', () => ({ getFrontBAttemptContext: reads.getFrontBAttemptContext }));
vi.mock('./learning', () => ({ PolicyError: class PolicyError extends Error {} }));
vi.mock('./db', () => ({
  db: async () => ({}),
  col: {
    attempts: () => ({ updateOne: reads.attemptUpdateOne, findOne: reads.attemptFindOne }),
    submissions: () => ({
      find: reads.submission,
      updateOne: reads.saveSubmission,
      findOne: reads.submissionFindOne,
      findOneAndUpdate: reads.submissionFindOneAndUpdate,
    }),
  },
}));

describe('geração de perguntas da entrevista técnica', () => {
  const userId = new ObjectId();
  const attemptId = new ObjectId();
  const session = { userId, role: 'student' as const, name: 'Teste' };
  const validQuestions = {
    questions: [
      { questionId: 'q1', text: 'Por que escolheu remover duplicatas dessa forma?', quote: 'Removi duplicatas pela chave do pedido.' },
      { questionId: 'q2', text: 'Como validou a soma de receita diária por loja?', quote: 'Somei a receita por loja e data.' },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    reads.attemptUpdateOne.mockResolvedValue({ matchedCount: 1 });
    reads.attemptFindOne.mockResolvedValue({ _id: attemptId, defenseStartedAt: new Date() });
    reads.saveSubmission.mockResolvedValue({ matchedCount: 1 });
    vi.stubEnv('OPENAI_API_KEY', 'sk-test');
    vi.stubEnv('OPENAI_MODEL', 'gpt-4.1-mini');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('interrompe a geração antes de chamar o provedor quando há só alternativas e nenhum CSV anterior', async () => {
    const answers = [{ questionId: 'q1', kind: 'analysis', selectedOptionId: 'opcao-longa', justification: '' }];
    reads.getOwnDefenseAttempt.mockResolvedValue({ _id: attemptId, userId, consent: { version: CONSENT_VERSION }, privateExam: {}, candidateAnswers: answers });
    reads.getFrontBAttemptContext.mockResolvedValue({ answers, interviewSource: { excerpts: [{ file: 'q1.txt', text: 'opcao-longa' }], criteria: [] } });
    reads.submission.mockReturnValue({ sort: () => ({ limit: () => ({ next: async () => null }) }) });
    const provider = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Chamada inesperada ao provedor.'));
    try {
      await expect(getInterviewQuestions(session, String(attemptId))).rejects.toThrow(MissingDefenseMaterialError);
      expect(reads.submission).toHaveBeenCalledWith({ attemptId, userId });
      expect(provider).not.toHaveBeenCalled();
      expect(reads.saveSubmission).not.toHaveBeenCalled();
    } finally { provider.mockRestore(); }
  });

  it('valida consentimento, reserva de envio em andamento e reaproveita perguntas já salvas', async () => {
    reads.getOwnDefenseAttempt.mockResolvedValueOnce({ _id: attemptId, userId, consent: undefined });
    await expect(getInterviewQuestions(session, String(attemptId))).rejects.toThrow(/Aceite o termo/);

    reads.getOwnDefenseAttempt.mockResolvedValue({ _id: attemptId, userId, consent: { version: CONSENT_VERSION } });
    reads.attemptUpdateOne.mockResolvedValueOnce({ matchedCount: 0 });
    reads.attemptFindOne.mockResolvedValueOnce({ _id: attemptId, defenseStartedAt: undefined });
    await expect(getInterviewQuestions(session, String(attemptId))).rejects.toThrow(/envio em andamento/);

    reads.attemptUpdateOne.mockResolvedValueOnce({ matchedCount: 0 });
    reads.attemptFindOne.mockResolvedValueOnce({ _id: attemptId, defenseStartedAt: new Date() });
    reads.submission.mockReturnValueOnce({ sort: () => ({ limit: () => ({ next: async () => ({ interviewQuestions: validQuestions }) }) }) });
    expect(await getInterviewQuestions(session, String(attemptId))).toEqual(validQuestions);
  });

  it('cria entrega sintética da prova (incluindo corrida 11000 e erros) e gera perguntas via OpenAI', async () => {
    const answers = [
      { questionId: 'analise-1', kind: 'analysis', selectedOptionId: 'b', justification: 'Removi duplicatas pela chave do pedido.' },
      { questionId: 'analise-2', kind: 'analysis', selectedOptionId: 'a', justification: 'Somei a receita por loja e data.' },
    ];
    const excerpts = [
      { file: 'analise-1.txt', text: 'b\nRemovi duplicatas pela chave do pedido.' },
      { file: 'analise-2.txt', text: 'a\nSomei a receita por loja e data.' },
    ];
    const examSubmission = {
      _id: attemptId, attemptId, userId, source: 'exam',
      excerpts: [
        { file: 'analise-1.txt', text: 'b\nRemovi duplicatas pela chave do pedido.' },
        { file: 'analise-2.txt', text: 'a\nSomei a receita por loja e data.' },
      ],
      interviewCriteria: [{ id: 'c1', label: 'C1', evidence: 'ev' }],
    };

    reads.getOwnDefenseAttempt.mockResolvedValue({ _id: attemptId, userId, consent: { version: CONSENT_VERSION }, privateExam: {}, candidateAnswers: answers });
    reads.getFrontBAttemptContext.mockResolvedValue({ answers, interviewSource: { excerpts, criteria: examSubmission.interviewCriteria } });
    reads.submission.mockReturnValue({ sort: () => ({ limit: () => ({ next: async () => null }) }) });

    // Upsert retorna 11000 (corrida) -> findOne encontra com interviewQuestions já geradas
    reads.saveSubmission.mockRejectedValueOnce(new MongoServerError({ message: 'dup', code: 11000 }));
    reads.submissionFindOne.mockResolvedValueOnce({ ...examSubmission, interviewQuestions: validQuestions });
    expect(await getInterviewQuestions(session, String(attemptId))).toEqual(validQuestions);

    // Upsert retorna erro diferente de 11000 -> propaga
    reads.saveSubmission.mockRejectedValueOnce(new Error('falha upsert'));
    await expect(getInterviewQuestions(session, String(attemptId))).rejects.toThrow('falha upsert');

    // findOne retorna null após upsert -> PolicyError
    reads.submissionFindOne.mockResolvedValueOnce(null);
    await expect(getInterviewQuestions(session, String(attemptId))).rejects.toThrow(/Não foi possível vincular/);

    // Sem env OPENAI -> erro de configuração
    reads.submissionFindOne.mockResolvedValueOnce(examSubmission);
    vi.stubEnv('OPENAI_API_KEY', '');
    await expect(getInterviewQuestions(session, String(attemptId))).rejects.toThrow(/não configurado/);
    vi.stubEnv('OPENAI_API_KEY', 'sk-test');

    // Geração completa com fonte exam
    reads.submissionFindOne.mockResolvedValueOnce(examSubmission);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ output: [{ content: [{ type: 'output_text', text: JSON.stringify(validQuestions) }] }] }),
    }));
    reads.submissionFindOneAndUpdate.mockImplementationOnce(async (_f: unknown, u: { $set: Record<string, unknown> }) => ({
      ...examSubmission, ...u.$set,
    }));
    expect(await getInterviewQuestions(session, String(attemptId))).toEqual(validQuestions);

    // Envio antigo de CSV não fundamenta a entrevista; erros HTTP e saída vazia com fonte exam
    const csvSubmission = {
      _id: new ObjectId(), attemptId, userId, source: 'csv',
      excerpts: examSubmission.excerpts,
      evaluation: { criteria: [{ id: 'c1', label: 'L1', evidence: 'ev' }] },
    };
    reads.getOwnDefenseAttempt.mockResolvedValue({ _id: attemptId, userId, consent: { version: CONSENT_VERSION } });
    reads.submission.mockReturnValueOnce({ sort: () => ({ limit: () => ({ next: async () => csvSubmission }) }) });
    await expect(getInterviewQuestions(session, String(attemptId))).rejects.toThrow(/justificativas escritas/);

    reads.submission.mockReturnValueOnce({ sort: () => ({ limit: () => ({ next: async () => examSubmission }) }) });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: false, status: 500 }));
    await expect(getInterviewQuestions(session, String(attemptId))).rejects.toThrow(/500/);

    reads.submission.mockReturnValueOnce({ sort: () => ({ limit: () => ({ next: async () => examSubmission }) }) });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ output: [{}] }) }));
    await expect(getInterviewQuestions(session, String(attemptId))).rejects.toThrow(/não retornou perguntas/);
  });
});
