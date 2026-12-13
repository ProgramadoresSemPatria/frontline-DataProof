import 'server-only';
import { MongoServerError, ObjectId, type Db } from 'mongodb';
import { decisionState } from '@/domain/attempt';
import { resolveDecision } from '@/domain/decision';
import { writtenDefenseLines } from '@/domain/defense-material';
import { canDecideAttempt, decisionSignals, readyScore } from '@/domain/decision-readiness';
import { integrityIndex } from '@/domain/integrity';
import { DEFAULT_POLICY } from '@/domain/scoring';
import { advanceAttemptState } from './attempt-state';
import { issueCredentialAutomatically } from './credential';
import { col, db, type AttemptDoc, type DecisionDoc, type SubmissionDoc } from './db';
import { getFrontBAttemptContext } from './front-b-attempt-context';
import { getOwnAttempt, PolicyError } from './learning';
import type { Session } from './session';

export class DecisionPendingError extends PolicyError {}

function latestDefenseSubmission(database: Db, attempt: AttemptDoc) {
  return col.submissions(database).find({ attemptId: attempt._id, userId: attempt.userId })
    .sort({ createdAt: -1 }).limit(1).next();
}

export async function getDefenseReadiness(attempt: AttemptDoc) {
  if (!canDecideAttempt(attempt.state, attempt.submittedAt) || attempt.trackId !== 'data-engineer') return 'pending';
  const submission = await latestDefenseSubmission(await db(), attempt);
  if (submission?.defenseEvaluation) return 'evaluated';
  if (submission?.interviewQuestions || submission?.excerpts?.length) return 'pending';
  if (attempt.privateExam && attempt.candidateAnswers
    && !attempt.candidateAnswers.some(answer => answer.kind === 'practice'
      ? writtenDefenseLines(answer.code).length : writtenDefenseLines(answer.justification, answer.selectedOptionId).length)) return 'missing_material';
  return 'pending';
}

async function finalScore(session: Session, attempt: AttemptDoc, submission: SubmissionDoc) {
  const usesFinalExam = submission.source === 'exam' || Boolean(attempt.privateExam && attempt.candidateAnswers);
  const context = usesFinalExam ? await getFrontBAttemptContext(session, attempt._id.toHexString()) : null;
  if (context?.correction.status === 'pending') throw new DecisionPendingError('Aguardando a correção da prova.');
  if (context && context.correction.status !== 'completed') {
    throw new PolicyError('A correção da prova ainda não foi concluída. Suas respostas foram preservadas.');
  }
  const grade = context?.correction.status === 'completed' ? context.correction.grade : null;
  const { score, reason } = readyScore({
    functionality: grade ? grade.functionalityPoints / DEFAULT_POLICY.weights.functionality : submission.evaluation?.functionality ?? NaN,
    quality: grade ? { normalized: grade.qualityPoints / DEFAULT_POLICY.weights.quality, evaluatorVersion: grade.promptVersion } : submission.qualityAssessment,
    defensePoints: submission.defenseEvaluation?.points,
    critical: grade ? [] : submission.evaluation?.critical ?? [],
    policy: DEFAULT_POLICY,
  });
  if (!score) throw new PolicyError(reason!);
  return score;
}

async function saveDecision(database: Db, record: DecisionDoc) {
  const decisions = col.decisions(database);
  const filter = { attemptId: record.attemptId };
  try {
    await decisions.updateOne(filter, { $setOnInsert: record }, { upsert: true });
  } catch (error) {
    if (!(error instanceof MongoServerError && error.code === 11000)) throw error;
  }
  const saved = await decisions.findOne(filter);
  if (!saved) throw new Error('A decisão não foi persistida.');
  return saved;
}

/** Calcula com fatos persistidos e devolve sempre a primeira decisão registrada. */
export async function decideAttempt(session: Session, attemptId: string): Promise<DecisionDoc> {
  const attempt = await getOwnAttempt(session, attemptId);
  if (!attempt.userId.equals(session.userId)) throw new PolicyError('Só o aluno solicita a decisão da própria tentativa.');
  const database = await db();
  const existing = await col.decisions(database).findOne({ attemptId: attempt._id });
  if (existing) return issueWhenApproved(existing);
  if (!canDecideAttempt(attempt.state, attempt.submittedAt)) {
    throw new PolicyError('Envie a prova final antes de solicitar a decisão; tentativas encerradas ou com falha não podem receber nova decisão.');
  }
  const submission = await latestDefenseSubmission(database, attempt);
  if (!submission?.defenseEvaluation) throw new PolicyError('Conclua a entrevista antes da decisão.');
  const score = await finalScore(session, attempt, submission);
  const events = await col.integrityEvents(database).find({ attemptId: attempt._id }).sort({ at: 1, _id: 1 }).toArray();
  return issueWhenApproved(await saveDecision(database, { _id: new ObjectId(), attemptId: attempt._id, submissionId: submission._id,
    userId: session.userId, decision: resolveDecision(score, events), score, signals: decisionSignals(events),
    integrityIndex: integrityIndex(events), createdAt: new Date() }));
}

/** A decisão encerra a tentativa enviada; aprovada, emite o certificado sem ação do aluno. Reler retoma o que falhou. */
async function issueWhenApproved(decision: DecisionDoc): Promise<DecisionDoc> {
  await advanceAttemptState(await db(), decision.attemptId, ['submitted'], decisionState(decision.decision.outcome));
  if (decision.decision.outcome === 'aprovar' && decision.score.passed) await issueCredentialAutomatically(decision.attemptId);
  return decision;
}

/** A correção da prova e a rubrica da defesa podem terminar em qualquer ordem. */
export async function finalizeDecisionWhenReady(session: Session, attemptId: string) {
  try {
    await decideAttempt(session, attemptId);
  } catch (error) {
    if (!(error instanceof PolicyError)) throw error;
  }
}

export async function getAttemptDecision(session: Session, attemptId: string) {
  const attempt = await getOwnAttempt(session, attemptId);
  return col.decisions(await db()).findOne({ attemptId: attempt._id });
}
