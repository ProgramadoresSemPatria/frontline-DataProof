import 'server-only';
import { ObjectId } from 'mongodb';
import { col, db, type AttemptDoc } from './db';
import { isCurrentAdmin, requireAdmin, type Session } from './session';
import { getTrack, type TrackId } from '@/domain/tracks';
import { ensureAttemptExam, generatePrivateDataEngineerExam, generatePrivateExam } from './data-engineer-exam';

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

export async function listRecentAttemptsForAdmin() {
  await requireAdmin();
  return col.attempts(await db()).find({}, { projection: { trackId: 1, state: 1, createdAt: 1 } })
    .sort({ createdAt: -1 }).limit(50).toArray();
}

/** Abre (ou reaproveita) a tentativa ativa do aluno na trilha. */
export async function startAttempt(session: Session, trackId: TrackId) {
  const track = getTrack(trackId);
  if (!track || track.status !== 'available') throw new PolicyError('Trilha ainda em preparação.');
  const d = await db();
  const existing = await col.attempts(d).findOne({ userId: session.userId, trackId, active: true });
  if (existing) {
    if (!existing.privateExam) await ensureAttemptExam(existing);
    return existing._id;
  }
  const now = new Date();
  const attemptId = new ObjectId();
  const privateExam = trackId === 'data-engineer'
    ? await generatePrivateDataEngineerExam(attemptId.toHexString())
    : await generatePrivateExam(attemptId.toHexString(), trackId);
  try {
    const r = await col.attempts(d).insertOne({ _id: attemptId, userId: session.userId, trackId, trackVersion: track.version, state: 'in_progress', active: true, createdAt: now, updatedAt: now, privateExam });
    return r.insertedId;
  } catch (error) {
    // Corrida entre dois cliques: o índice único parcial garante uma só ativa.
    const again = await col.attempts(d).findOne({ userId: session.userId, trackId, active: true });
    if (again) {
      if (!again.privateExam) await ensureAttemptExam(again);
      return again._id;
    }
    throw error;
  }
}

/** Resumo da trilha para a tela da tentativa. */
export async function attemptSummary(attempt: AttemptDoc) {
  const track = getTrack(attempt.trackId)!;
  return { track, blocks: track.blocks };
}
