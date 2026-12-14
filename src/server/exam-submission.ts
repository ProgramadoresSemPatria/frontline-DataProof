import 'server-only';
import { ZodError } from 'zod';
import { transition } from '@/domain/attempt';
import { InvalidCandidateAnswersError, validateCandidateAnswers } from '@/domain/candidate-answers';
import type { CandidateAnswers } from '@/domain/contracts';
import { hasCheckIn } from '@/domain/checkin';
import { col, db } from './db';
import { ensureAttemptExam } from './data-engineer-exam';
import { getOwnAttempt, NotFoundError, PolicyError } from './learning';
import { checkAndRecordSubmissionSimilarity } from './similarity';
import type { Session } from './session';

async function getEditableAttempt(session: Session, attemptId: string) {
  let attempt = await getOwnAttempt(session, attemptId);
  if (!attempt.userId.equals(session.userId)) throw new PolicyError('Só o candidato pode editar as próprias respostas.');
  if (attempt.state !== 'in_progress') throw new PolicyError('Esta prova já foi enviada ou foi encerrada.');
  if (!hasCheckIn(attempt.checkIn)) throw new PolicyError('Conclua o check-in (selfie e documento) antes de responder.');

  if (!attempt.privateExam) {
    await ensureAttemptExam(attempt);
    attempt = await getOwnAttempt(session, attemptId);
  }
  if (!attempt.privateExam) throw new Error('A prova privada da tentativa não foi persistida.');
  if (attempt.privateExam.profile !== attempt.trackId) throw new PolicyError('A prova privada não corresponde à trilha da tentativa.');
  return attempt;
}

function parseAnswers(attempt: Awaited<ReturnType<typeof getEditableAttempt>>, input: unknown): CandidateAnswers {
  try {
    return validateCandidateAnswers(attempt.privateExam!, input);
  } catch (error) {
    if (error instanceof ZodError || error instanceof InvalidCandidateAnswersError) {
      throw new PolicyError('As respostas não correspondem ao formato desta prova.');
    }
    throw error;
  }
}

/** Salva o rascunho completo sem calcular nota nem executar o código enviado. */
export async function saveCandidateAnswers(session: Session, attemptId: string, input: unknown) {
  const attempt = await getEditableAttempt(session, attemptId);
  const candidateAnswers = parseAnswers(attempt, input);
  const result = await col.attempts(await db()).updateOne(
    { _id: attempt._id, userId: session.userId, state: 'in_progress' },
    { $set: { candidateAnswers, updatedAt: new Date() } },
  );
  if (result.matchedCount === 0) throw new PolicyError('Esta prova já foi enviada ou foi encerrada.');
}

/** Faz o envio final de forma atômica e encerra a tentativa para impedir novas alterações. */
export async function submitCandidateAnswers(session: Session, attemptId: string, input: unknown) {
  const attempt = await getEditableAttempt(session, attemptId);
  const candidateAnswers = parseAnswers(attempt, input);
  const state = transition(attempt.state, 'submitted');
  const submittedAt = new Date();
  const result = await col.attempts(await db()).updateOne(
    { _id: attempt._id, userId: session.userId, state: 'in_progress' },
    { $set: { candidateAnswers, state, active: false, submittedAt, updatedAt: submittedAt } },
  );
  if (result.matchedCount === 0) throw new PolicyError('Esta prova já foi enviada ou foi encerrada.');
  // A verificação de similaridade nunca descarta o envio já persistido do aluno.
  await checkAndRecordSubmissionSimilarity({
    _id: attempt._id,
    userId: session.userId,
    trackId: attempt.trackId,
    candidateAnswers,
  }).catch(() => null);
  return submittedAt;
}

export { NotFoundError, PolicyError };
