'use server';
import { revalidatePath } from 'next/cache';
import { NotFoundError, PolicyError } from '@/server/learning';
import { acceptConsent as saveConsent } from '@/server/integrity';
import { acceptDefenseConsent as saveDefenseConsent } from '@/server/defense-attempt';
import { requireUser } from '@/server/session';
import type { FormState } from '@/app/action-state';

export async function acceptConsent(_: FormState, form: FormData): Promise<FormState> {
  const session = await requireUser();
  const attemptId = String(form.get('attemptId'));
  if (form.get('aceite') !== 'on') return { error: 'Marque a caixa para aceitar o termo.' };
  try {
    await saveConsent(session, attemptId);
  } catch (e) {
    if (e instanceof PolicyError) return { error: e.message };
    if (e instanceof NotFoundError) return { error: 'Tentativa não encontrada.' };
    throw e;
  }
  revalidatePath(`/tentativas/${attemptId}/desafio`);
  return { ok: 'Termo aceito.' };
}

export async function acceptDefenseConsent(_: FormState, form: FormData): Promise<FormState> {
  const session = await requireUser();
  const attemptId = String(form.get('attemptId'));
  if (form.get('aceite') !== 'on') return { error: 'Marque a caixa para aceitar o termo.' };
  try {
    await saveDefenseConsent(session, attemptId);
  } catch (error) {
    if (error instanceof PolicyError) return { error: error.message };
    if (error instanceof NotFoundError) return { error: 'Tentativa não encontrada.' };
    throw error;
  }
  revalidatePath(`/tentativas/${attemptId}/defesa`);
  return { ok: 'Termo aceito.' };
}
