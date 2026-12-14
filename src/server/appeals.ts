import 'server-only';
import { MongoServerError, ObjectId } from 'mongodb';
import { z } from 'zod';
import { decisionState } from '@/domain/attempt';
import { advanceAttemptState } from './attempt-state';
import { issueCredentialAutomatically } from './credential';
import { col, db } from './db';
import { getOwnAttempt, NotFoundError, PolicyError, toId } from './learning';
import { isCurrentAdmin, type Session } from './session';

export const appealReasonSchema = z.string().trim().min(20, 'Explique a contestação em ao menos 20 caracteres.').max(2000);
export const reviewSchema = z.object({
  outcome: z.enum(['aprovar', 'reprovar', 'anular', 'nova_defesa', 'manter_desclassificacao', 'nova_tentativa']),
  reason: z.string().trim().min(20, 'Explique a revisão em ao menos 20 caracteres.').max(2000),
});

export async function getOwnAppeal(session: Session, attemptId: string) {
  const attempt = await getOwnAttempt(session, attemptId);
  const d = await db();
  const appeal = await col.appeals(d).find({ attemptId: attempt._id }).sort({ createdAt: -1 }).limit(1).next();
  if (appeal?.kind === 'expired_defense' && appeal.review?.outcome === 'nova_defesa') await reopenDefense(d, attempt._id);
  return appeal;
}

/** Uma transcrição vencida antes da nota exige nova defesa, mesmo se o último turno ainda não ocorreu. */
export async function canRequestDefenseReview(session: Session, attemptId: string) {
  const attempt = await getOwnAttempt(session, attemptId);
  if (!attempt.userId.equals(session.userId) || !attempt.defenseAnsweredIndices?.length || attempt.defenseReopenedAt) return false;
  const d = await db();
  const submission = await col.submissions(d).find({ attemptId: attempt._id }).sort({ createdAt: -1 }).limit(1).next();
  if (!submission?.interviewQuestions || submission.defenseEvaluation) return false;
  if (await col.decisions(d).findOne({ attemptId: attempt._id })) return false;
  const answers = await col.defenseAnswers(d).countDocuments({ submissionId: submission._id, status: 'complete', expiresAt: { $gt: new Date() } });
  return answers < attempt.defenseAnsweredIndices.length;
}

export async function requestDefenseReview(session: Session, attemptId: string) {
  const attempt = await getOwnAttempt(session, attemptId);
  if (!attempt.userId.equals(session.userId)) throw new PolicyError('Só o aluno solicita revisão da própria defesa.');
  if (!await canRequestDefenseReview(session, attemptId)) throw new PolicyError('A revisão desta defesa não está disponível.');
  try {
    // O índice único antigo exige decisionId; para esse pedido sem decisão, o ID da tentativa é uma chave sentinela.
    await col.appeals(await db()).insertOne({ _id: new ObjectId(), decisionId: attempt._id, kind: 'expired_defense', attemptId: attempt._id, userId: session.userId,
      reason: 'Transcrições indisponíveis antes da avaliação automática.', createdAt: new Date() });
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) throw new PolicyError('A revisão já foi solicitada.');
    throw error;
  }
}

export async function submitDisqualificationAppeal(session: Session, attemptId: string, rawReason: unknown) {
  const attempt = await getOwnAttempt(session, attemptId);
  if (!attempt.userId.equals(session.userId)) throw new PolicyError('Só o aluno contesta a própria desclassificação.');
  if (attempt.state !== 'disqualified') throw new PolicyError('Só tentativas desclassificadas podem usar esta contestação.');
  const reason = appealReasonSchema.parse(rawReason);
  try {
    // O índice único exige decisionId; sem decisão formal, o ID da tentativa atua como chave única.
    await col.appeals(await db()).insertOne({
      _id: new ObjectId(),
      decisionId: attempt._id,
      kind: 'disqualification',
      attemptId: attempt._id,
      userId: session.userId,
      reason,
      createdAt: new Date(),
    });
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) throw new PolicyError('Esta desclassificação já foi contestada.');
    throw error;
  }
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
  // 'submitted' cobre decisões gravadas antes de a decisão atualizar o estado.
  await advanceAttemptState(d, attempt._id, ['submitted', 'approved', 'failed'], 'awaiting_review');
}

export async function listPendingAppeals(session: Session) {
  const d = await db();
  if (!await isCurrentAdmin(session, d)) throw new PolicyError('Acesso restrito ao admin.');
  return col.appeals(d).find({ review: { $exists: false } }).sort({ createdAt: 1 }).toArray();
}

export async function getAppealForReview(session: Session, appealId: string) {
  const id = toId(appealId);
  if (!id) throw new NotFoundError();
  const d = await db();
  if (!await isCurrentAdmin(session, d)) throw new PolicyError('Acesso restrito ao admin.');
  const appeal = await col.appeals(d).findOne({ _id: id });
  if (!appeal) throw new NotFoundError();
  if (appeal.kind === 'expired_defense' && appeal.review?.outcome === 'nova_defesa') await reopenDefense(d, appeal.attemptId);
  const needsDecision = !appeal.kind;
  const decision = needsDecision ? await col.decisions(d).findOne({ _id: appeal.decisionId }) : null;
  if (needsDecision && !decision) throw new NotFoundError();
  const attempt = appeal.kind === 'disqualification' ? await col.attempts(d).findOne({ _id: appeal.attemptId }) : null;
  if (appeal.kind === 'disqualification' && !attempt) throw new NotFoundError();
  return { appeal, decision, attempt };
}

async function reopenDefense(d: Awaited<ReturnType<typeof db>>, attemptId: ObjectId) {
  // A data torna o reinício idempotente: uma releitura nunca apaga respostas novas.
  await col.attempts(d).updateOne({ _id: attemptId, defenseReopenedAt: { $exists: false } }, {
    $set: { defenseAnsweredIndices: [], defenseReopenedAt: new Date() },
  });
}

export async function reviewAppeal(session: Session, appealId: string, raw: unknown) {
  const id = toId(appealId);
  if (!id) throw new NotFoundError();
  const value = reviewSchema.parse(raw);
  const d = await db();
  if (!await isCurrentAdmin(session, d)) throw new PolicyError('Acesso restrito ao admin.');
  const appeal = await col.appeals(d).findOne({ _id: id });
  if (!appeal) throw new NotFoundError();
  const allowed = appeal.kind === 'expired_defense'
    ? value.outcome === 'nova_defesa'
    : appeal.kind === 'disqualification'
      ? value.outcome === 'manter_desclassificacao' || value.outcome === 'nova_tentativa'
      : value.outcome === 'aprovar' || value.outcome === 'reprovar' || value.outcome === 'anular';
  if (!allowed) {
    throw new PolicyError('Resultado incompatível com o tipo de revisão.');
  }
  if (appeal.kind === 'expired_defense' && !appeal.review) {
    const attempt = await col.attempts(d).findOne({ _id: appeal.attemptId });
    if (!attempt?.defenseAnsweredIndices?.length || attempt.defenseReopenedAt) throw new PolicyError('Defesa já reaberta.');
  }
  if (value.outcome === 'aprovar') {
    const decision = await col.decisions(d).findOne({ _id: appeal.decisionId });
    if (!decision) throw new NotFoundError();
    if (!decision.score.passed) throw new PolicyError('A revisão não pode aprovar uma nota abaixo dos critérios da política.');
  }
  const result = await col.appeals(d).updateOne({ _id: id, review: { $exists: false } }, {
    $set: { review: { ...value, reviewerId: session.userId, reviewedAt: new Date() } },
  });
  if (!result.matchedCount && !(appeal.kind === 'expired_defense' && appeal.review?.outcome === 'nova_defesa')) throw new PolicyError('Contestação inexistente ou já revisada.');
  if (appeal.kind === 'expired_defense') await reopenDefense(d, appeal.attemptId);
  if (!appeal.kind && value.outcome !== 'nova_defesa' && value.outcome !== 'manter_desclassificacao' && value.outcome !== 'nova_tentativa') {
    await advanceAttemptState(d, appeal.attemptId, ['awaiting_review', 'submitted'], decisionState(value.outcome, true));
  }
  // A revisão humana que aprova libera o certificado na hora, sem depender de o aluno voltar ao resultado.
  if (value.outcome === 'aprovar') await issueCredentialAutomatically(appeal.attemptId);
}
