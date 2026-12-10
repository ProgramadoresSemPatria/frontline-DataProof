import 'server-only';
import { generateExam, toPublicExam, type GeneratedExam } from '@/domain/question-generator';
import type { PublicExam } from '@/domain/contracts';
import { deriveSeed } from '@/domain/data-engineer/dataset';
import { env } from './env';
import type { AttemptDoc } from './db';
import { col, db } from './db';
import { loadDataEngineerQuestionBank } from './data-engineer-question-bank';

/** Gera uma prova determinística por tentativa, mantendo gabaritos e rubricas no Mongo do servidor. */
export async function generatePrivateDataEngineerExam(attemptId: string): Promise<GeneratedExam> {
  const bank = await loadDataEngineerQuestionBank();
  return { ...generateExam({
    seed: deriveSeed(env().VARIANT_SECRET, `${attemptId}:${bank.version}`),
    profile: 'data-engineer',
    questionBankVersion: bank.version,
    templates: bank.templates,
  }), qualityRubric: bank.qualityRubric };
}

/** Persiste a prova uma única vez e devolve somente a projeção pública ao chamador. */
export async function ensureDataEngineerExam(attempt: AttemptDoc): Promise<PublicExam> {
  if (attempt.trackId !== 'data-engineer') throw new Error('A prova solicitada não pertence à trilha Data Engineer.');
  const database = await db();
  let privateExam = attempt.privateExam;

  if (!privateExam) {
    const generated = await generatePrivateDataEngineerExam(attempt._id.toHexString());
    const updated = await col.attempts(database).findOneAndUpdate(
      { _id: attempt._id, privateExam: { $exists: false } },
      { $set: { privateExam: generated, updatedAt: new Date() } },
      { returnDocument: 'after' },
    );
    const persisted = updated ?? await col.attempts(database).findOne({ _id: attempt._id });
    if (!persisted?.privateExam) throw new Error('Não foi possível persistir a prova da tentativa.');
    privateExam = persisted.privateExam;
  }

  return toPublicExam(privateExam);
}
