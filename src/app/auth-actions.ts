'use server';
import { redirect } from 'next/navigation';
import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { col, db } from '@/server/db';
import { endSession, hashPassword, startSession, verifyPassword } from '@/server/session';
import type { FormState } from '@/app/action-state';

const SignUp = z.object({
  name: z.string().trim().min(2, 'Informe seu nome').max(80),
  email: z.string().trim().toLowerCase().email('E-mail inválido'),
  password: z.string().min(10, 'A senha precisa de ao menos 10 caracteres').max(200),
});

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const parsed = SignUp.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = await db();
  const _id = new ObjectId();
  try {
    await col.users(d).insertOne({ _id, email: parsed.data.email, name: parsed.data.name, passwordHash: await hashPassword(parsed.data.password), role: 'student', createdAt: new Date() });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) return { error: 'Já existe uma conta com este e-mail.' };
    throw e;
  }
  await startSession({ userId: _id, role: 'student', name: parsed.data.name });
  redirect('/trilhas');
}

const SignIn = z.object({ email: z.string().trim().toLowerCase().email('E-mail inválido'), password: z.string().min(1, 'Informe a senha') });

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const parsed = SignIn.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const user = await col.users(await db()).findOne({ email: parsed.data.email });
  // Mesma mensagem para e-mail inexistente e senha errada.
  if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) return { error: 'E-mail ou senha incorretos.' };
  await startSession({ userId: user._id, role: user.role, name: user.name });
  redirect(user.role === 'admin' ? '/admin' : '/trilhas');
}

export async function signOut() {
  await endSession();
  redirect('/entrar');
}

