import 'server-only';
import { Binary, ObjectId } from 'mongodb';
import { transition } from '@/domain/attempt';
import { col, db, type AttemptDoc, type IntegrityEventDoc } from './db';
import type { Session } from './session';
import { getOwnAttempt, PolicyError } from './learning';
import { CONSENT_VERSION, hasConsent, heartbeatGap, integrityIndex, isSessionLive, type ClientEvent, type IntegrityEventType } from '@/domain/integrity';
import { TRACKS } from '@/domain/tracks';
import { hasCheckIn, type CheckInKind } from '@/domain/checkin';

/** Tetos por tentativa: protegem o banco de um cliente que envia sem parar. */
const MAX_EVENTS_PER_ATTEMPT = 2_000;
const MAX_PHOTOS_PER_ATTEMPT = 30;

/** Reserva `n` vagas do teto num único update atômico: envios simultâneos não passam do limite. */
async function reserveQuota(attemptId: ObjectId, kind: 'events' | 'photos', n: number, max: number) {
  const field = `integrityQuota.${kind}`;
  const r = await col.attempts(await db()).updateOne(
    { _id: attemptId, $or: [{ [field]: { $exists: false } }, { [field]: { $lte: max - n } }] },
    { $inc: { [field]: n } },
  );
  if (r.matchedCount === 0) throw new PolicyError(kind === 'events' ? 'Limite de eventos da tentativa atingido.' : 'Limite de fotos da tentativa atingido.');
}

export const isOpen = (a: AttemptDoc) => a.state === 'created' || a.state === 'in_progress';

/** Tentativa do próprio aluno (admin não conta) e ainda aberta. */
async function ownOpenAttempt(session: Session, attemptId: string) {
  const attempt = await getOwnAttempt(session, attemptId);
  if (!attempt.userId.equals(session.userId)) throw new PolicyError('Só o aluno age na própria tentativa.');
  if (!isOpen(attempt)) throw new PolicyError('Tentativa encerrada.');
  return attempt;
}

/** Só o próprio aluno registra eventos, e só com a tentativa aberta. */
export async function recordEvents(session: Session, attemptId: string, events: ClientEvent[], origin: IntegrityEventDoc['origin']) {
  const disqualification = events.find(e => e.type === 'trocou_aba' || e.type === 'saiu_tela_cheia');
  if (disqualification && (disqualification.type === 'trocou_aba' || disqualification.type === 'saiu_tela_cheia')) {
    const otherEvents = events.filter(e => e.type !== 'trocou_aba' && e.type !== 'saiu_tela_cheia');
    if (otherEvents.length) await recordEvents(session, attemptId, otherEvents, origin);
    await disqualifyOnIntegrityViolation(session, attemptId, disqualification.type, disqualification.durationMs);
    return;
  }
  const attempt = await ownOpenAttempt(session, attemptId);
  await reserveQuota(attempt._id, 'events', events.length, MAX_EVENTS_PER_ATTEMPT);
  const at = new Date();
  const docs = events.map(e => ({ _id: new ObjectId(), attemptId: attempt._id, userId: session.userId, type: e.type, durationMs: e.durationMs, evidence: e.evidence, origin, at }));
  await col.integrityEvents(await db()).insertMany(docs, { ignoreUndefined: true });
}

/** Desclassifica ao trocar de aba ou sair da tela cheia; estado e evento são persistidos no servidor. */
export async function disqualifyOnIntegrityViolation(session: Session, attemptId: string, reason: 'trocou_aba' | 'saiu_tela_cheia', durationMs?: number) {
  const attempt = await getOwnAttempt(session, attemptId);
  if (!attempt.userId.equals(session.userId)) throw new PolicyError('Só o aluno age na própria tentativa.');
  const at = new Date();
  const eventId = new ObjectId();
  let audit: NonNullable<AttemptDoc['disqualification']>;
  if (attempt.state === 'disqualified' && attempt.disqualification?.reason === reason) {
    audit = attempt.disqualification;
  } else {
    if (attempt.state !== 'in_progress') throw new PolicyError('A tentativa já foi encerrada.');
    const nextState = transition(attempt.state, 'disqualified');
    const changed = await col.attempts(await db()).updateOne(
      { _id: attempt._id, userId: session.userId, state: attempt.state },
      { $set: { state: nextState, active: false, disqualification: { reason, at, durationMs, eventId }, updatedAt: at }, $inc: { 'integrityQuota.events': 1 } },
    );
    const current = changed.matchedCount ? null : await getOwnAttempt(session, attemptId);
    if (!changed.matchedCount && (current?.state !== 'disqualified' || current.disqualification?.reason !== reason)) {
      throw new PolicyError('A tentativa já foi encerrada.');
    }
    audit = changed.matchedCount ? { reason, at, durationMs, eventId } : current!.disqualification!;
  }

  // O _id guardado no estado torna a gravação repetível se a rede falhar após a transição.
  const event = { _id: audit.eventId, attemptId: attempt._id, userId: session.userId, type: audit.reason,
    durationMs: audit.durationMs, evidence: 'página da prova ficou oculta', origin: 'navegador' as const, at: audit.at };
  try {
    await col.integrityEvents(await db()).insertOne(event, { ignoreUndefined: true });
  } catch (error) {
    if (!(error && typeof error === 'object' && 'code' in error && error.code === 11000)) throw error;
  }
}

export async function listEvents(attemptId: ObjectId) {
  return col.integrityEvents(await db()).find({ attemptId }).sort({ at: 1 }).toArray();
}

export async function integritySummary(attemptId: ObjectId) {
  const all = await listEvents(attemptId);
  const counts: Partial<Record<IntegrityEventDoc['type'], number>> = {};
  for (const e of all) counts[e.type] = (counts[e.type] ?? 0) + 1;
  const events = all.slice(-50).reverse().map(e => ({ type: e.type, durationMs: e.durationMs, evidence: e.evidence, origin: e.origin, at: e.at }));
  return { index: integrityIndex(all), events, counts };
}

export async function acceptConsent(session: Session, attemptId: string) {
  const attempt = await ownOpenAttempt(session, attemptId);
  await col.attempts(await db()).updateOne({ _id: attempt._id }, { $set: { consent: { version: CONSENT_VERSION, acceptedAt: new Date() } } });
}

/** Nova sessão de prova substitui a anterior; se a anterior ainda estava viva, é segunda sessão. */
export async function startExamSession(session: Session, attemptId: string, resumeId?: string) {
  const attempt = await ownOpenAttempt(session, attemptId);
  if (!hasConsent(attempt.consent)) throw new PolicyError('Aceite o termo antes de iniciar a prova.');
  if (!hasCheckIn(attempt.checkIn)) throw new PolicyError('Conclua o check-in (selfie e documento) antes de iniciar a prova.');
  const now = new Date();
  if (resumeId && attempt.examSession?.id === resumeId) {
    const resumed = await col.attempts(await db()).findOneAndUpdate(
      { _id: attempt._id, userId: session.userId, state: 'in_progress', 'examSession.id': resumeId },
      { $set: { 'examSession.seenAt': now, updatedAt: now } },
      { returnDocument: 'after' },
    );
    if (resumed?.examSession?.id === resumeId) return resumeId;
  }
  const id = crypto.randomUUID();
  const before = await col.attempts(await db()).findOneAndUpdate(
    { _id: attempt._id, userId: session.userId, state: 'in_progress' },
    { $set: { examSession: { id, seenAt: now }, updatedAt: now } },
    { returnDocument: 'before' },
  );
  if (!before) throw new PolicyError('A tentativa já foi encerrada.');
  if (isSessionLive(before?.examSession?.seenAt, now)) await recordEvents(session, attemptId, [{ type: 'segunda_sessao', evidence: 'prova aberta em outra aba ou dispositivo' }], 'navegador');
  return id;
}

/** Batimento da sessão: false se ela foi substituída por outra. Um intervalo acima de 30 s vira sem_batimento. */
export async function beatExamSession(session: Session, attemptId: string, id: string) {
  const attempt = await ownOpenAttempt(session, attemptId);
  const now = new Date();
  const before = await col.attempts(await db()).findOneAndUpdate({ _id: attempt._id, 'examSession.id': id }, { $set: { 'examSession.seenAt': now } }, { returnDocument: 'before' });
  if (!before) return false;
  const gap = heartbeatGap(before.examSession?.seenAt, now);
  if (gap !== null) await recordEvents(session, attemptId, [{ type: 'sem_batimento', durationMs: Math.min(gap, 3_600_000) }], 'navegador');
  return true;
}

export const MAX_PHOTO_BYTES = 200 * 1024;

/** Foto de alerta: só o aluno, com a tentativa aberta. */
export async function savePhoto(session: Session, attemptId: string, type: IntegrityEventType, bytes: Uint8Array) {
  const attempt = await ownOpenAttempt(session, attemptId);
  await reserveQuota(attempt._id, 'photos', 1, MAX_PHOTOS_PER_ATTEMPT);
  await col.integrityPhotos(await db()).insertOne({ _id: new ObjectId(), attemptId: attempt._id, userId: session.userId, type, at: new Date(), data: new Binary(bytes) });
}

/** Foto do check-in: só o aluno, com a tentativa aberta e o termo aceito. Reenviar substitui a anterior. */
export async function saveCheckInPhoto(session: Session, attemptId: string, kind: CheckInKind, bytes: Uint8Array) {
  const attempt = await ownOpenAttempt(session, attemptId);
  if (!hasConsent(attempt.consent)) throw new PolicyError('Aceite o termo antes do check-in.');
  const at = new Date();
  await col.checkInPhotos(await db()).updateOne(
    { attemptId: attempt._id, kind },
    { $set: { userId: session.userId, at, data: new Binary(bytes) }, $setOnInsert: { _id: new ObjectId() } },
    { upsert: true },
  );
  await col.attempts(await db()).updateOne({ _id: attempt._id }, { $set: { [`checkIn.${kind}`]: at, updatedAt: at } });
}

/** Fotos do check-in sem os bytes (para o admin). */
export async function listCheckInPhotos(attemptId: ObjectId) {
  return col.checkInPhotos(await db()).find({ attemptId }, { projection: { data: 0 } }).sort({ kind: -1 }).toArray();
}

export async function getCheckInPhoto(attemptId: ObjectId, kind: CheckInKind) {
  return col.checkInPhotos(await db()).findOne({ attemptId, kind });
}

/** Lista de fotos sem os bytes (para o admin). */
export async function listPhotos(attemptId: ObjectId) {
  return col.integrityPhotos(await db()).find({ attemptId }, { projection: { data: 0 } }).sort({ at: 1 }).toArray();
}

export async function getPhoto(attemptId: ObjectId, photoId: ObjectId) {
  return col.integrityPhotos(await db()).findOne({ _id: photoId, attemptId });
}

/** Tentativas com eventos de integridade, mais recentes primeiro (painel do admin). */
export async function listFlaggedAttempts() {
  const d = await db();
  const groups = await col.integrityEvents(d).aggregate<{ _id: ObjectId; count: number; last: Date }>([
    { $group: { _id: '$attemptId', count: { $sum: 1 }, last: { $max: '$at' } } }, { $sort: { last: -1 } }, { $limit: 100 },
  ]).toArray();
  const attempts = await col.attempts(d).find({ _id: { $in: groups.map(g => g._id) } }).toArray();
  const users = await col.users(d).find({ _id: { $in: attempts.map(a => a.userId) } }, { projection: { name: 1 } }).toArray();
  return Promise.all(groups.map(async g => {
    const a = attempts.find(x => x._id.equals(g._id));
    const all = await listEvents(g._id);
    return {
      attemptId: g._id.toHexString(), count: g.count, last: g.last, index: integrityIndex(all),
      student: users.find(u => a && u._id.equals(a.userId))?.name ?? '—',
      track: TRACKS.find(t => t.id === a?.trackId)?.title ?? '—',
    };
  }));
}
