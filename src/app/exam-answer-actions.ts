'use server';
import { revalidatePath } from 'next/cache';
import { NotFoundError, PolicyError, saveCandidateAnswers, submitCandidateAnswers } from '@/server/exam-submission';
import { requireUser } from '@/server/session';
import { ObjectId } from 'mongodb';
import { env } from '@/server/env';
import { correctSubmittedAttempt, getAiCorrection } from '@/server/ai-correction';
import { getOwnAttempt } from '@/server/learning';
import { normalizeAiCorrectionStatus } from '@/domain/ai-correction-status';
import { finalizeDecisionWhenReady } from '@/server/decision';
import type { FormState } from '@/app/action-state';

function readAnswerForm(form: FormData) {
  const attemptId = form.get('attemptId');
  const serialized = form.get('candidateAnswers');
  if (typeof attemptId !== 'string' || typeof serialized !== 'string') {
    throw new PolicyError('Não foi possível ler as respostas desta prova.');
  }
  try {
    return { attemptId, answers: JSON.parse(serialized) as unknown };
  } catch {
    throw new PolicyError('As respostas enviadas não estão em um formato válido.');
  }
}

function actionError(error: unknown): FormState {
  if (error instanceof PolicyError) return { error: error.message };
  if (error instanceof NotFoundError) return { error: 'Tentativa não encontrada.' };
  throw error;
}

export async function saveCandidateAnswersAction(form: FormData): Promise<FormState> {
  const session = await requireUser();
  try {
    const { attemptId, answers } = readAnswerForm(form);
    await saveCandidateAnswers(session, attemptId, answers);
    return { ok: 'Respostas salvas automaticamente.' };
  } catch (error) {
    return actionError(error);
  }
}

export async function submitCandidateAnswersAction(_: FormState, form: FormData): Promise<FormState> {
  const session = await requireUser();
  try {
    const { attemptId, answers } = readAnswerForm(form);
    await submitCandidateAnswers(session, attemptId, answers);
    if (env().A7_AI_ENABLED === '1') {
      const correction = await correctSubmittedAttempt(new ObjectId(attemptId));
      if (correction.status === 'completed') await finalizeDecisionWhenReady(session, attemptId);
    }
    revalidatePath(`/tentativas/${attemptId}/desafio`);
    return { ok: 'Prova enviada com sucesso.' };
  } catch (error) {
    return actionError(error);
  }
}

/** Reprocessa a correção que terminou em falha da plataforma. Sem nova tentativa e sem perda de nota. */
export async function retryAiCorrectionAction(_: FormState, form: FormData): Promise<FormState> {
  const session = await requireUser();
  try {
    const attemptId = form.get('attemptId');
    if (typeof attemptId !== 'string') throw new PolicyError('Tentativa inválida.');
    const attempt = await getOwnAttempt(session, attemptId);
    if (!attempt.userId.equals(session.userId)) throw new PolicyError('Só o candidato pode reprocessar a própria correção.');
    if (attempt.state !== 'submitted') throw new PolicyError('Esta tentativa não está aguardando correção.');
    if (env().A7_AI_ENABLED !== '1') throw new PolicyError('A correção por IA está desligada no momento.');
    const current = await getAiCorrection(attempt._id);
    if (!current || normalizeAiCorrectionStatus(current.status) !== 'infra_failure') {
      throw new PolicyError('A correção desta prova não precisa ser reprocessada.');
    }
    const correction = await correctSubmittedAttempt(attempt._id);
    if (correction.status === 'completed') await finalizeDecisionWhenReady(session, attemptId);
    revalidatePath(`/tentativas/${attemptId}/desafio`);
    return correction.status === 'completed'
      ? { ok: 'Correção concluída.' }
      : { error: 'A plataforma ainda não conseguiu corrigir. Suas respostas seguem preservadas; tente de novo mais tarde.' };
  } catch (error) {
    return actionError(error);
  }
}
