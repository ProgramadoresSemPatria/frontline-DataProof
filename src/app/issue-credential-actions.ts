'use server';
import { redirect } from 'next/navigation';
import { issueApprovedCredential, credentialIssueConfig } from '@/server/credential';
import { NotFoundError, PolicyError } from '@/server/learning';
import { requireUser } from '@/server/session';
import type { FormState } from './action-state';

export async function issueCredentialAction(_: FormState, form: FormData): Promise<FormState> {
  const session = await requireUser();
  const attemptId = String(form.get('attemptId') ?? '');
  let credentialId: string;
  try {
    const credential = await issueApprovedCredential(session, attemptId, credentialIssueConfig());
    credentialId = credential._id.toHexString();
  } catch (error) {
    if (error instanceof NotFoundError) return { error: 'Tentativa não encontrada.' };
    if (error instanceof PolicyError) return { error: error.message };
    if (error instanceof Error && error.message === 'Emissão de credenciais não configurada.') {
      return { error: 'A emissão de certificados ainda não está configurada.' };
    }
    throw error;
  }
  redirect(`/verify/${credentialId}`);
}
