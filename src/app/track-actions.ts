'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { TRACKS, type TrackId } from '@/domain/tracks';
import { setWatched, startAttempt } from '@/server/learning';
import { requireUser } from '@/server/session';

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
