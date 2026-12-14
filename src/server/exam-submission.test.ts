import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import type { AttemptDoc } from './db';
import type { Session } from './session';
import type { GeneratedExam } from '@/domain/question-generator';

vi.mock('server-only', () => ({}));
const mocked = vi.hoisted(() => ({
  getOwnAttempt: vi.fn(),
  db: vi.fn(),
  updateOne: vi.fn(),
  ensureAttemptExam: vi.fn(),
  PolicyError: class PolicyError extends Error {},
  NotFoundError: class NotFoundError extends Error {},
}));
vi.mock('./learning', () => ({
  getOwnAttempt: mocked.getOwnAttempt,
  PolicyError: mocked.PolicyError,
  NotFoundError: mocked.NotFoundError,
}));
vi.mock('./db', () => ({ db: mocked.db, col: { attempts: () => ({ updateOne: mocked.updateOne }) } }));
vi.mock('./data-engineer-exam', () => ({ ensureAttemptExam: mocked.ensureAttemptExam }));

import { saveCandidateAnswers, submitCandidateAnswers } from './exam-submission';

const userId = new ObjectId();
const attemptId = new ObjectId();
const session: Session = { userId, role: 'student', name: 'Candidata' };
const privateExam: GeneratedExam = {
  schemaVersion: 1,
  profile: 'data-engineer',
  questionBankVersion: 'v1',
  questions: [
    {
      id: 'a1', kind: 'analysis', prompt: 'Q1', points: 2,
      options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }],
      correctOptionId: 'a', wrongAnswerPenalty: 1 / 3, parameterValues: {},
      rubric: { version: 'r1', criteria: [{ id: 'c1', description: 'C1', maxPoints: 2 }] },
    },
  ],
};
const validAnswers = [{ kind: 'analysis', questionId: 'a1', selectedOptionId: 'a', justification: 'ok' }];

const openAttempt = (overrides: Partial<AttemptDoc> = {}): AttemptDoc => ({
  _id: attemptId, userId, trackId: 'data-engineer', trackVersion: 1, state: 'in_progress', active: true,
  createdAt: new Date(), updatedAt: new Date(), privateExam, checkIn: { selfie: new Date(), documento: new Date() },
  ...overrides,
});

describe('salvamento e envio final de respostas da prova', () => {
  it('bloqueia salvar e enviar respostas sem check-in concluído', async () => {
    const pending = openAttempt({ checkIn: { selfie: new Date() } });
    mocked.getOwnAttempt.mockResolvedValueOnce(pending).mockResolvedValueOnce(pending);
    await expect(saveCandidateAnswers(session, attemptId.toHexString(), validAnswers)).rejects.toThrow(/check-in/);
    await expect(submitCandidateAnswers(session, attemptId.toHexString(), validAnswers)).rejects.toThrow(/check-in/);
    expect(mocked.updateOne).not.toHaveBeenCalled();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mocked.db.mockResolvedValue({});
    mocked.updateOne.mockResolvedValue({ matchedCount: 1 });
    mocked.ensureAttemptExam.mockResolvedValue({});
  });

  it('recusa envio após desclassificação, de outra conta ou com perfil incompatível', async () => {
    mocked.getOwnAttempt.mockResolvedValueOnce(openAttempt({ state: 'disqualified', active: false }));
    await expect(submitCandidateAnswers(session, attemptId.toHexString(), [])).rejects.toBeInstanceOf(mocked.PolicyError);

    mocked.getOwnAttempt.mockResolvedValueOnce(openAttempt({ userId: new ObjectId() }));
    await expect(saveCandidateAnswers(session, attemptId.toHexString(), validAnswers)).rejects.toThrow(/próprias respostas/);

    mocked.getOwnAttempt.mockResolvedValueOnce(openAttempt({ privateExam: { ...privateExam, profile: 'full-stack' } }));
    await expect(saveCandidateAnswers(session, attemptId.toHexString(), validAnswers)).rejects.toThrow(/não corresponde à trilha/);
  });

  it('gera prova privada sob demanda e falha se ela continuar ausente', async () => {
    mocked.getOwnAttempt
      .mockResolvedValueOnce(openAttempt({ privateExam: undefined }))
      .mockResolvedValueOnce(openAttempt({ privateExam }));
    await saveCandidateAnswers(session, attemptId.toHexString(), validAnswers);
    expect(mocked.ensureAttemptExam).toHaveBeenCalledTimes(1);

    mocked.getOwnAttempt
      .mockResolvedValueOnce(openAttempt({ privateExam: undefined }))
      .mockResolvedValueOnce(openAttempt({ privateExam: undefined }));
    await expect(saveCandidateAnswers(session, attemptId.toHexString(), validAnswers)).rejects.toThrow(/não foi persistida/);
  });

  it('valida formato das respostas, salva rascunho e envia atomicamente', async () => {
    mocked.getOwnAttempt.mockResolvedValue(openAttempt());

    // ZodError -> PolicyError
    await expect(saveCandidateAnswers(session, attemptId.toHexString(), 'invalido')).rejects.toThrow(/formato desta prova/);

    // InvalidCandidateAnswersError -> PolicyError
    await expect(saveCandidateAnswers(session, attemptId.toHexString(), [
      { kind: 'analysis', questionId: 'desconhecida', selectedOptionId: 'a', justification: '' },
    ])).rejects.toThrow(/formato desta prova/);

    // Erro inesperado dentro de validateCandidateAnswers propaga
    const brokenExam = { ...privateExam, questions: null as unknown as GeneratedExam['questions'] };
    mocked.getOwnAttempt.mockResolvedValueOnce(openAttempt({ privateExam: brokenExam }));
    await expect(saveCandidateAnswers(session, attemptId.toHexString(), validAnswers)).rejects.toBeInstanceOf(TypeError);

    // matchedCount === 0 em save e submit
    mocked.updateOne.mockResolvedValueOnce({ matchedCount: 0 });
    await expect(saveCandidateAnswers(session, attemptId.toHexString(), validAnswers)).rejects.toThrow(/já foi enviada/);

    mocked.updateOne.mockResolvedValueOnce({ matchedCount: 0 });
    await expect(submitCandidateAnswers(session, attemptId.toHexString(), validAnswers)).rejects.toThrow(/já foi enviada/);

    // Envio com sucesso retorna submittedAt
    mocked.updateOne.mockResolvedValueOnce({ matchedCount: 1 });
    const submittedAt = await submitCandidateAnswers(session, attemptId.toHexString(), validAnswers);
    expect(submittedAt).toBeInstanceOf(Date);
  });
});
