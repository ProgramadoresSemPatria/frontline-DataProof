'use server';
import { revalidatePath } from 'next/cache';
import { revokeCredential } from '@/server/credential-revocation';
import { NotFoundError, PolicyError } from '@/server/learning';
import { requireAdmin } from '@/server/session';
import type { FormState } from './action-state';

/** A ação autentica no banco antes de alterar a credencial. */
export async function revokeCredentialAction(_: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  try {
    await revokeCredential(admin, String(form.get('credentialId') ?? ''), String(form.get('reason') ?? ''));
  } catch (error) {
    if (error instanceof PolicyError) return { error: error.message };
    if (error instanceof NotFoundError) return { error: 'Credencial não encontrada.' };
    throw error;
  }
  revalidatePath('/admin/credenciais');
  return { ok: 'Credencial revogada.' };
}
