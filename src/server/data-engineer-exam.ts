import 'server-only';
import { generateExam, toPublicExam, type GeneratedExam } from '@/domain/question-generator';
import type { PublicExam } from '@/domain/contracts';
import { deriveSeed } from '@/domain/data-engineer/dataset';
import { env } from './env';
import type { AttemptDoc } from './db';
import { col, db } from './db';
import { loadDataEngineerQuestionBank } from './data-engineer-question-bank';
import { loadProfileQuestionBank } from './profile-question-bank';
import type { TrackId } from '@/domain/tracks';

export class QuestionBankUnavailableError extends Error {}

async function loadQuestionBank(profile: TrackId) {
  try {
    return profile === 'data-engineer'
      ? await loadDataEngineerQuestionBank()
      : await loadProfileQuestionBank(profile);
  } catch {
    throw new QuestionBankUnavailableError(`O banco de questões de ${profile} ainda não está disponível.`);
  }
}

/** A escolha só fica ativa quando o conteúdo privado foi carregado e validado. */
export async function isQuestionBankReady(profile: TrackId) {
  try {
    await loadQuestionBank(profile);
    return true;
  } catch (error) {
    if (error instanceof QuestionBankUnavailableError) return false;
    throw error;
  }
}

/** Gera uma prova determinística por tentativa, mantendo gabaritos e rubricas no Mongo do servidor. */
export async function generatePrivateExam(attemptId: string, profile: TrackId): Promise<GeneratedExam> {
  const bank = await loadQuestionBank(profile);
  return { ...generateExam({
    seed: deriveSeed(env().VARIANT_SECRET, `${attemptId}:${bank.version}`),
    profile,
    questionBankVersion: bank.version,
    templates: bank.templates,
  }), qualityRubric: bank.qualityRubric };
}

export const generatePrivateDataEngineerExam = (attemptId: string) => generatePrivateExam(attemptId, 'data-engineer');

/** Persiste a prova uma única vez e devolve somente a projeção pública ao chamador. */
export async function ensureAttemptExam(attempt: AttemptDoc): Promise<PublicExam> {
  const database = await db();
  let privateExam = attempt.privateExam;

  if (!privateExam) {
    const generated = await generatePrivateExam(attempt._id.toHexString(), attempt.trackId);
    const updated = await col.attempts(database).findOneAndUpdate(
      { _id: attempt._id, privateExam: { $exists: false } },
      { $set: { privateExam: generated, updatedAt: new Date() } },
      { returnDocument: 'after' },
    );
    const persisted = updated ?? await col.attempts(database).findOne({ _id: attempt._id });
    if (!persisted?.privateExam) throw new Error('Não foi possível persistir a prova da tentativa.');
    privateExam = persisted.privateExam;
  }

  if (privateExam.profile !== attempt.trackId) throw new Error('A prova privada não corresponde à trilha da tentativa.');

  return toPublicExam(privateExam);
}

export async function ensureDataEngineerExam(attempt: AttemptDoc): Promise<PublicExam> {
  if (attempt.trackId !== 'data-engineer') throw new Error('A prova solicitada não pertence à trilha Data Engineer.');
  return ensureAttemptExam(attempt);
}
