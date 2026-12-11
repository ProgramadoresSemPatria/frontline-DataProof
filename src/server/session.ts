import 'server-only';
import { SignJWT, errors, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ObjectId, type Db } from 'mongodb';
import bcrypt from 'bcryptjs';
import { env } from './env';
import { col, db, type Role } from './db';

const COOKIE = 'dp_session';
const MAX_AGE = 60 * 60 * 24 * 7;
const key = () => new TextEncoder().encode(env().SESSION_SECRET);

export type Session = { userId: ObjectId; role: Role; name: string };

export const hashPassword = (password: string) => bcrypt.hash(password, 12);
export const verifyPassword = (password: string, hash: string) => bcrypt.compare(password, hash);

export async function startSession(s: { userId: ObjectId; role: Role; name: string }) {
  const token = await new SignJWT({ role: s.role, name: s.name }).setProtectedHeader({ alg: 'HS256' })
    .setSubject(s.userId.toHexString()).setIssuedAt().setExpirationTime(`${MAX_AGE}s`).sign(key());
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: MAX_AGE });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

export async function getSession(): Promise<Session | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const secret = key();
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] });
    if (!payload.sub || !ObjectId.isValid(payload.sub)) return null;
    const role = payload.role === 'admin' ? 'admin' : 'student';
    return { userId: new ObjectId(payload.sub), role, name: String(payload.name ?? '') };
  } catch (error) {
    // Token inválido, expirado ou adulterado = sem sessão. Outros erros (ex.: configuração) devem aparecer.
    if (error instanceof errors.JOSEError) return null;
    throw error;
  }
}

export async function requireUser(): Promise<Session> {
  const s = await getSession();
  if (!s) redirect('/entrar');
  return s;
}

/** O papel no cookie pode estar desatualizado após promoção ou rebaixamento. */
export async function isCurrentAdmin(session: Session, database: Db): Promise<boolean> {
  return Boolean(await col.users(database).findOne({ _id: session.userId, role: 'admin' }, { projection: { _id: 1 } }));
}

/** Confere o papel no banco (o do cookie pode estar desatualizado se o papel mudou). */
export async function requireAdmin(): Promise<Session> {
  const s = await requireUser();
  if (!await isCurrentAdmin(s, await db())) redirect('/trilhas');
  return { ...s, role: 'admin' };
}
