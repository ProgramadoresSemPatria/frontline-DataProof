'use client';
import { useActionState } from 'react';
import type { FormState } from '@/app/action-state';

export function AuthForm({ action, mode }: { action: (s: FormState, f: FormData) => Promise<FormState>; mode: 'entrar' | 'cadastro' }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form className="stack" action={formAction}>
      {mode === 'cadastro' && <label>Nome<input name="name" autoComplete="name" required /></label>}
      <label>E-mail<input name="email" type="email" autoComplete="email" required /></label>
      <label>Senha<input name="password" type="password" autoComplete={mode === 'cadastro' ? 'new-password' : 'current-password'} minLength={mode === 'cadastro' ? 10 : 1} required /></label>
      {state?.error && <p className="error" role="alert">{state.error}</p>}
      <button disabled={pending} aria-busy={pending}>{pending ? 'Aguarde…' : mode === 'cadastro' ? 'Criar conta' : 'Entrar'}</button>
    </form>
  );
}
