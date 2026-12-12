'use server';
import { redirect } from 'next/navigation';
import { TRACKS, type TrackId } from '@/domain/tracks';
import { startAttempt } from '@/server/learning';
import { requireUser } from '@/server/session';
import { QuestionBankUnavailableError } from '@/server/data-engineer-exam';

export async function startTrack(form: FormData) {
  const session = await requireUser();
  const trackId = String(form.get('trackId'));
  if (!TRACKS.some(t => t.id === trackId)) redirect('/trilhas');
  let id;
  try {
    id = await startAttempt(session, trackId as TrackId);
  } catch (error) {
    if (error instanceof QuestionBankUnavailableError) redirect('/trilhas?banco=indisponivel');
    throw error;
  }
  redirect(`/tentativas/${id.toHexString()}`);
}
