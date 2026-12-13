import 'server-only';
import { ObjectId } from 'mongodb';
import { findSimilarSubmissions, formatSimilarityEvidence, type SimilarityMatch } from '@/domain/similarity';
import { col, db, type AttemptDoc } from './db';

/** Limite de envios recentes da mesma trilha comparados por submissão. */
const MAX_PEERS_TO_COMPARE = 200;

/**
 * Compara o envio recém-finalizado com tentativas anteriores de outros usuários na mesma trilha
 * e registra o sinal `envio_similar` de forma idempotente quando acima do limiar.
 */
export async function checkAndRecordSubmissionSimilarity(
  attempt: Pick<AttemptDoc, '_id' | 'userId' | 'trackId' | 'candidateAnswers'>,
): Promise<SimilarityMatch | null> {
  if (!attempt.candidateAnswers?.length) return null;
  const database = await db();
  const peers = await col.attempts(database)
    .find(
      {
        trackId: attempt.trackId,
        userId: { $ne: attempt.userId },
        _id: { $ne: attempt._id },
        submittedAt: { $exists: true },
        candidateAnswers: { $exists: true },
      },
      { projection: { _id: 1, userId: 1, candidateAnswers: 1 } },
    )
    .sort({ submittedAt: -1 })
    .limit(MAX_PEERS_TO_COMPARE)
    .toArray();

  const matches = findSimilarSubmissions(
    { attemptId: attempt._id.toHexString(), userId: attempt.userId.toHexString(), answers: attempt.candidateAnswers },
    peers.map((peer) => ({
      attemptId: peer._id.toHexString(),
      userId: peer.userId.toHexString(),
      answers: peer.candidateAnswers,
    })),
  );
  const topMatch = matches[0];
  if (!topMatch) return null;

  const events = col.integrityEvents(database);
  const existing = await events.findOne({ attemptId: attempt._id, type: 'envio_similar' });
  if (!existing) {
    await events.insertOne({
      _id: new ObjectId(),
      attemptId: attempt._id,
      userId: attempt.userId,
      type: 'envio_similar',
      evidence: formatSimilarityEvidence(topMatch),
      origin: 'app',
      at: new Date(),
    });
  }
  return topMatch;
}
