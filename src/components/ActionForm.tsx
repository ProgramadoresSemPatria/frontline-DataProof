'use client';
import { useActionState, type ReactNode } from 'react';
import type { FormState } from '@/app/action-state';

/** Formulário com retorno de erro/sucesso de uma server action. */
export function ActionForm({ action, children, submit, className = 'stack' }: { action: (s: FormState, f: FormData) => Promise<FormState>; children: ReactNode; submit: string; className?: string }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form className={className} action={formAction}>
      {children}
      {state?.error && <p className="error" role="alert">{state.error}</p>}
      {state?.ok && <p role="status">{state.ok}</p>}
      <button disabled={pending} aria-busy={pending}>{pending ? 'Enviando…' : submit}</button>
    </form>
  );
}
