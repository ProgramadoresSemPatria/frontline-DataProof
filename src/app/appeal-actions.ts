'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { FormState } from './action-state';
import { submitAppeal, submitDisqualificationAppeal, reviewAppeal, requestDefenseReview } from '@/server/appeals';
import { NotFoundError, PolicyError } from '@/server/learning';
import { requireAdmin, requireUser } from '@/server/session';

function formError(error: unknown): FormState {
  if (error instanceof z.ZodError) return { error: error.issues[0]?.message ?? 'Dados inválidos.' };
  if (error instanceof NotFoundError) return { error: 'Registro não encontrado.' };
  if (error instanceof PolicyError) return { error: error.message };
  throw error;
}

export async function contestDecision(_: FormState, form: FormData): Promise<FormState> {
  const session = await requireUser();
  const attemptId = String(form.get('attemptId') ?? '');
  try {
    await submitAppeal(session, attemptId, form.get('reason'));
  } catch (error) { return formError(error); }
  revalidatePath(`/tentativas/${attemptId}/resultado`);
  revalidatePath('/admin/contestacoes');
  return { ok: 'Contestação enviada para revisão humana.' };
}

export async function requestReviewForExpiredDefense(_: FormState, form: FormData): Promise<FormState> {
  const session = await requireUser();
  const attemptId = String(form.get('attemptId') ?? '');
  try { await requestDefenseReview(session, attemptId); }
  catch (error) { return formError(error); }
  revalidatePath(`/tentativas/${attemptId}/resultado`);
  revalidatePath('/admin/contestacoes');
  return { ok: 'Pedido enviado para revisão humana.' };
}

export async function contestDisqualification(_: FormState, form: FormData): Promise<FormState> {
  const session = await requireUser();
  const attemptId = String(form.get('attemptId') ?? '');
  try {
    await submitDisqualificationAppeal(session, attemptId, form.get('reason'));
  } catch (error) { return formError(error); }
  revalidatePath(`/tentativas/${attemptId}/desafio`);
  revalidatePath(`/tentativas/${attemptId}/resultado`);
  revalidatePath('/admin/contestacoes');
  return { ok: 'Contestação enviada para revisão humana.' };
}

export async function recordAppealReview(_: FormState, form: FormData): Promise<FormState> {
  const session = await requireAdmin();
  const appealId = String(form.get('appealId') ?? '');
  try {
    await reviewAppeal(session, appealId, { outcome: form.get('outcome'), reason: form.get('reason') });
  } catch (error) { return formError(error); }
  revalidatePath(`/admin/contestacoes/${appealId}`);
  revalidatePath('/admin/contestacoes');
  return { ok: 'Revisão registrada.' };
}
