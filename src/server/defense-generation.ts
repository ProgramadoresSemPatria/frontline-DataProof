import 'server-only';
import { randomUUID } from 'node:crypto';
import type { Collection, Filter } from 'mongodb';
import type { SubmissionDoc } from './db';
import { PolicyError } from './learning';

type ResultKey = 'interviewQuestions' | 'followupQuestion' | 'defenseEvaluation';
type GeneratedFields = Partial<Pick<SubmissionDoc, ResultKey | 'interviewPromptVersion' | 'followupPromptVersion' | 'followupGeneratedAt'>>;

/** A reserva e o resultado ficam no mesmo documento. O token cerca escritas de instâncias substituídas. */
export async function generateDefenseStage<T>(
  submissions: Collection<SubmissionDoc>, submission: SubmissionDoc, stage: ResultKey,
  pending: Filter<SubmissionDoc>, read: (doc: SubmissionDoc) => T | null | undefined,
  generate: () => Promise<GeneratedFields>,
): Promise<T> {
  const target = { _id: submission._id, attemptId: submission.attemptId, userId: submission.userId };
  const path = `generationLeases.${stage}`;
  const token = randomUUID();
  // As chamadas HTTP têm timeout de até 30 s. A folga cobre validação e persistência.
  const lease = { token, expiresAt: new Date(Date.now() + 60_000) };
  const claimed = await submissions.updateOne({ ...target, $and: [pending, { $or: [
    { [path]: { $exists: false } }, { [`${path}.expiresAt`]: { $lte: new Date() } },
  ] }] }, { $set: { [path]: lease } });
  if (claimed.matchedCount) {
    const owned = { ...target, [`${path}.token`]: token };
    try {
      const fields = await generate();
      const saved = await submissions.findOneAndUpdate({ ...owned, [`${path}.expiresAt`]: { $gt: new Date() }, $and: [pending] }, {
        $set: fields, $unset: { [path]: '' },
      }, { returnDocument: 'after' });
      if (saved) {
        const result = read(saved);
        if (result) return result;
      }
    } catch (error) {
      await submissions.updateOne(owned, { $unset: { [path]: '' } });
      throw error;
    }
  }
  const current = await submissions.findOne(target);
  const result = current && read(current);
  if (result) return result;
  throw new PolicyError('Esta etapa da entrevista está em andamento. Aguarde e tente novamente.');
}
