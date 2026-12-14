import 'server-only';
import type { Db, ObjectId } from 'mongodb';
import { transition, type AttemptState } from '@/domain/attempt';
import { col } from './db';

/**
 * Move a tentativa de um dos estados `from` para `to`. O filtro pelo estado anterior torna a escrita
 * idempotente e segura sob concorrência: só a primeira escrita vence; as demais não casam e não fazem nada.
 */
export async function advanceAttemptState(database: Db, attemptId: ObjectId, from: readonly AttemptState[], to: AttemptState) {
  for (const state of from) transition(state, to);
  const result = await col.attempts(database).updateOne({ _id: attemptId, state: { $in: [...from] } }, { $set: { state: to, updatedAt: new Date() } });
  return result.modifiedCount > 0;
}
