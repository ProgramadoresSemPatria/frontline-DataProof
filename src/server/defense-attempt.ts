import 'server-only';
import { CONSENT_VERSION } from '@/domain/integrity';
import { hasDefense } from '@/domain/tracks';
import { col, db } from './db';
import { getOwnAttempt, PolicyError } from './learning';
import type { Session } from './session';

export async function getOwnDefenseAttempt(session: Session, attemptId: string) {
  const attempt = await getOwnAttempt(session, attemptId);
  if (!attempt.userId.equals(session.userId)) throw new PolicyError('Só o aluno responde à própria defesa.');
  if (!hasDefense(attempt.trackId)) throw new PolicyError('Defesa indisponível nesta trilha.');
  if (attempt.state !== 'submitted' || !attempt.submittedAt) throw new PolicyError('Envie a prova final antes de iniciar a entrevista.');
  return attempt;
}

export async function acceptDefenseConsent(session: Session, attemptId: string) {
  const attempt = await getOwnDefenseAttempt(session, attemptId);
  const saved = await col.attempts(await db()).updateOne(
    { _id: attempt._id, userId: session.userId, state: 'submitted', submittedAt: attempt.submittedAt },
    { $set: { consent: { version: CONSENT_VERSION, acceptedAt: new Date() } } },
  );
  if (!saved.matchedCount) throw new PolicyError('A entrevista não está mais disponível.');
}
