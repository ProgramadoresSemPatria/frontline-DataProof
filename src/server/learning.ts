import 'server-only';
import { ObjectId } from 'mongodb';
import { col, db, type AttemptDoc } from './db';
import type { Session } from './session';
import { isCurrentAdmin } from './session';
import { getTrack, type TrackId } from '@/domain/tracks';
import { generatePrivateDataEngineerExam } from './data-engineer-exam';

export class NotFoundError extends Error {}
export class PolicyError extends Error {}

export const toId = (id: string) => (ObjectId.isValid(id) ? new ObjectId(id) : null);

/** Só o dono (ou admin) enxerga a tentativa; para os outros ela "não existe". */
export async function getOwnAttempt(session: Session, attemptId: string): Promise<AttemptDoc> {
  const id = toId(attemptId);
  if (!id) throw new NotFoundError();
  const d = await db();
  const filter = session.role === 'admin' && await isCurrentAdmin(session, d)
    ? { _id: id } : { _id: id, userId: session.userId };
  const a = await col.attempts(d).findOne(filter);
  if (!a) throw new NotFoundError();
  return a;
}

export async function listOwnAttempts(session: Session) {
  return col.attempts(await db()).find({ userId: session.userId }).sort({ createdAt: -1 }).toArray();
}

/** Abre (ou reaproveita) a tentativa ativa do aluno na trilha. */
export async function startAttempt(session: Session, trackId: TrackId) {
  const track = getTrack(trackId);
  if (!track || track.status !== 'available') throw new PolicyError('Trilha ainda em preparação.');
  const d = await db();
  const existing = await col.attempts(d).findOne({ userId: session.userId, trackId, active: true });
  if (existing) {
    await ensureAttemptExam(d, existing);
    return existing._id;
  }
  const now = new Date();
  const attemptId = new ObjectId();
  const privateExam = trackId === 'data-engineer'
    ? await generatePrivateDataEngineerExam(attemptId.toHexString())
    : undefined;
  try {
    const r = await col.attempts(d).insertOne({ _id: attemptId, userId: session.userId, trackId, trackVersion: track.version, state: 'in_progress', active: true, createdAt: now, updatedAt: now, ...(privateExam ? { privateExam } : {}) });
    return r.insertedId;
  } catch (error) {
    // Corrida entre dois cliques: o índice único parcial garante uma só ativa.
    const again = await col.attempts(d).findOne({ userId: session.userId, trackId, active: true });
    if (again) {
      await ensureAttemptExam(d, again);
      return again._id;
    }
    throw error;
  }
}

async function ensureAttemptExam(d: Awaited<ReturnType<typeof db>>, attempt: AttemptDoc) {
  if (attempt.trackId !== 'data-engineer' || attempt.privateExam) return;
  const privateExam = await generatePrivateDataEngineerExam(attempt._id.toHexString());
  await col.attempts(d).updateOne(
    { _id: attempt._id, privateExam: { $exists: false } },
    { $set: { privateExam, updatedAt: new Date() } },
  );
}

export async function listVideos(trackId: TrackId) {
  return col.videos(await db()).find({ trackId }).sort({ createdAt: 1 }).toArray();
}

export async function watchedVideoIds(attemptId: ObjectId) {
  const rows = await col.videoProgress(await db()).find({ attemptId }).project<{ videoId: ObjectId }>({ videoId: 1 }).toArray();
  return new Set(rows.map(r => r.videoId.toHexString()));
}

/** Marcar/desfazer assistido. Autodeclarado: não gera pontos. */
export async function setWatched(session: Session, attemptId: string, videoId: string, watched: boolean) {
  const attempt = await getOwnAttempt(session, attemptId);
  if (!attempt.userId.equals(session.userId)) throw new PolicyError('Só o aluno marca o próprio progresso.');
  const vid = toId(videoId);
  const d = await db();
  const video = vid && await col.videos(d).findOne({ _id: vid, trackId: attempt.trackId });
  if (!video) throw new NotFoundError();
  if (watched) await col.videoProgress(d).updateOne({ attemptId: attempt._id, videoId: video._id }, { $setOnInsert: { _id: new ObjectId(), userId: session.userId, watchedAt: new Date() } }, { upsert: true });
  else await col.videoProgress(d).deleteOne({ attemptId: attempt._id, videoId: video._id });
}

/** Resumo do progresso para a tela da tentativa. */
export async function attemptSummary(attempt: AttemptDoc) {
  const track = getTrack(attempt.trackId)!;
  const [videos, watched] = await Promise.all([listVideos(attempt.trackId), watchedVideoIds(attempt._id)]);
  const blocks = track.blocks.map(b => {
    const bv = videos.filter(v => v.blockId === b.id);
    return { ...b, videos: bv.map(v => ({ id: v._id.toHexString(), title: v.title, youtubeId: v.youtubeId, status: v.status, watched: watched.has(v._id.toHexString()) })) };
  });
  return { track, blocks,
    watchedCount: blocks.reduce((a, b) => a + b.videos.filter(v => v.watched).length, 0), videoCount: videos.length };
}
