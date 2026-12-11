'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { CredentialConfigurationError, issueApprovedCredential } from '@/server/credential';
import { revokeCredential } from '@/server/credential-revocation';
import { NotFoundError, PolicyError } from '@/server/learning';
import { requireAdmin, requireUser } from '@/server/session';
import type { FormState } from './action-state';

export async function issueCredentialAction(_: FormState, form: FormData): Promise<FormState> {
  const session = await requireUser();
  const attemptId = String(form.get('attemptId') ?? '');
  let credentialId: string;
  try {
    const credential = await issueApprovedCredential(session, attemptId);
    credentialId = credential._id.toHexString();
  } catch (error) {
    if (error instanceof PolicyError) return { error: error.message };
    if (error instanceof NotFoundError) return { error: 'Tentativa não encontrada.' };
    if (error instanceof CredentialConfigurationError) return { error: 'A emissão de certificados está indisponível no momento.' };
    throw error;
  }
  revalidatePath(`/tentativas/${attemptId}/resultado`);
  redirect(`/verify/${credentialId}`);
}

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
