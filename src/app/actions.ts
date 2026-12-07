'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { col, db } from '@/server/db';
import { endSession, hashPassword, requireAdmin, requireUser, startSession, verifyPassword } from '@/server/session';
import { NotFoundError, PolicyError, setWatched, startAttempt } from '@/server/learning';
import { submitOutputs } from '@/server/challenge';
import { TRACKS, type TrackId } from '@/domain/tracks';
import { youtubeIdFrom } from '@/domain/youtube';

export type FormState = { error?: string; ok?: string } | undefined;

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

export async function startTrack(form: FormData) {
  const session = await requireUser();
  const trackId = String(form.get('trackId'));
  if (!TRACKS.some(t => t.id === trackId)) redirect('/trilhas');
  const id = await startAttempt(session, trackId as TrackId);
  redirect(`/tentativas/${id.toHexString()}`);
}

export async function toggleWatched(form: FormData) {
  const session = await requireUser();
  const attemptId = String(form.get('attemptId'));
  await setWatched(session, attemptId, String(form.get('videoId')), form.get('watched') === '1');
  revalidatePath(`/tentativas/${attemptId}`);
}

export async function uploadOutputs(_: FormState, form: FormData): Promise<FormState> {
  const session = await requireUser();
  const attemptId = String(form.get('attemptId'));
  const file = (k: string) => { const f = form.get(k); return f instanceof File ? f : null; };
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

const Video = z.object({
  trackId: z.enum(['full-stack', 'ai-engineer', 'data-engineer']),
  blockId: z.string().min(1),
  title: z.string().trim().min(3, 'Título muito curto').max(160),
  url: z.string().trim().url('URL inválida'),
});

export async function addVideo(_: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const [trackId, blockId] = String(form.get('block') ?? '').split(':');
  const parsed = Video.safeParse({ ...Object.fromEntries(form), trackId, blockId });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const track = TRACKS.find(t => t.id === parsed.data.trackId)!;
  if (!track.blocks.some(b => b.id === parsed.data.blockId)) return { error: 'Bloco não pertence à trilha.' };
  const youtubeId = youtubeIdFrom(parsed.data.url);
  if (!youtubeId) return { error: 'Use um link de vídeo do YouTube (youtube.com/watch?v=… ou youtu.be/…).' };
  await col.videos(await db()).insertOne({ _id: new ObjectId(), trackId: parsed.data.trackId, blockId: parsed.data.blockId, title: parsed.data.title, youtubeId, status: 'active', addedBy: admin.userId, createdAt: new Date() });
  revalidatePath('/admin');
  return { ok: 'Vídeo cadastrado.' };
}

export async function setVideoStatus(form: FormData) {
  await requireAdmin();
  const id = ObjectId.isValid(String(form.get('videoId'))) ? new ObjectId(String(form.get('videoId'))) : null;
  const status = form.get('status') === 'unavailable' ? 'unavailable' : 'active';
  if (id) await col.videos(await db()).updateOne({ _id: id }, { $set: { status } });
  revalidatePath('/admin');
}
