'use server';
import { revalidatePath } from 'next/cache';
import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { TRACKS, type TrackId } from '@/domain/tracks';
import { youtubeIdFrom } from '@/domain/youtube';
import { col, db } from '@/server/db';
import { requireAdmin } from '@/server/session';
import type { FormState } from '@/app/action-state';

const Video = z.object({
  trackId: z.enum(TRACKS.map(t => t.id) as [TrackId, ...TrackId[]]),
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
