'use server';
import { revalidatePath } from 'next/cache';
import { NotFoundError, PolicyError } from '@/server/learning';
import { submitOutputs } from '@/server/challenge';
import { requireUser } from '@/server/session';
import type { FormState } from '@/app/action-state';

export async function uploadOutputs(_: FormState, form: FormData): Promise<FormState> {
  const session = await requireUser();
  const attemptId = String(form.get('attemptId'));
  const file = (key: string) => {
    const value = form.get(key);
    return value instanceof File ? value : null;
  };
  try {
    await submitOutputs(session, attemptId, { clean: file('clean'), dailyRevenue: file('dailyRevenue'), rerun_clean: file('rerun_clean'), rerun_dailyRevenue: file('rerun_dailyRevenue') });
  } catch (e) {
    if (e instanceof PolicyError) return { error: e.message };
    if (e instanceof NotFoundError) return { error: 'Tentativa não encontrada.' };
    throw e;
  }
  revalidatePath(`/tentativas/${attemptId}/desafio`);
  return { ok: 'Saídas avaliadas. Veja o resultado abaixo.' };
}
