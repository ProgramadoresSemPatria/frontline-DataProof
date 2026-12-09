import 'server-only';
import { MongoServerError, ObjectId } from 'mongodb';
import { z } from 'zod';
import { col, db } from './db';
import { getOwnAttempt, NotFoundError, PolicyError, toId } from './learning';
import type { Session } from './session';

export const appealReasonSchema = z.string().trim().min(20, 'Explique a contestação em ao menos 20 caracteres.').max(2000);
export const reviewSchema = z.object({
  outcome: z.enum(['aprovar', 'reprovar', 'anular']),
  reason: z.string().trim().min(20, 'Explique a revisão em ao menos 20 caracteres.').max(2000),
});

export async function getOwnAppeal(session: Session, attemptId: string) {
  const attempt = await getOwnAttempt(session, attemptId);
  return col.appeals(await db()).findOne({ attemptId: attempt._id });
}

export async function submitAppeal(session: Session, attemptId: string, rawReason: unknown) {
  const attempt = await getOwnAttempt(session, attemptId);
  if (!attempt.userId.equals(session.userId)) throw new PolicyError('Só o aluno contesta a própria decisão.');
  const reason = appealReasonSchema.parse(rawReason);
  const d = await db();
  const decision = await col.decisions(d).findOne({ attemptId: attempt._id, userId: session.userId });
  if (!decision) throw new PolicyError('Ainda não existe decisão para contestar.');
  try {
    await col.appeals(d).insertOne({ _id: new ObjectId(), decisionId: decision._id,
      attemptId: attempt._id, userId: session.userId, reason, createdAt: new Date() });
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) throw new PolicyError('Esta decisão já foi contestada.');
    throw error;
  }
}

export async function listPendingAppeals(session: Session) {
  if (session.role !== 'admin') throw new PolicyError('Acesso restrito ao admin.');
  return col.appeals(await db()).find({ review: { $exists: false } }).sort({ createdAt: 1 }).toArray();
}

export async function getAppealForReview(session: Session, appealId: string) {
  if (session.role !== 'admin') throw new PolicyError('Acesso restrito ao admin.');
  const id = toId(appealId);
  if (!id) throw new NotFoundError();
  const d = await db();
  const appeal = await col.appeals(d).findOne({ _id: id });
  if (!appeal) throw new NotFoundError();
  const decision = await col.decisions(d).findOne({ _id: appeal.decisionId });
  if (!decision) throw new NotFoundError();
  return { appeal, decision };
}

export async function reviewAppeal(session: Session, appealId: string, raw: unknown) {
  if (session.role !== 'admin') throw new PolicyError('Acesso restrito ao admin.');
  const id = toId(appealId);
  if (!id) throw new NotFoundError();
  const value = reviewSchema.parse(raw);
  const result = await col.appeals(await db()).updateOne({ _id: id, review: { $exists: false } }, {
    $set: { review: { ...value, reviewerId: session.userId, reviewedAt: new Date() } },
  });
  if (!result.matchedCount) throw new PolicyError('Contestação inexistente ou já revisada.');
}
