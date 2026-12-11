import 'server-only';
import { generateExam, type GeneratedExam } from '@/domain/question-generator';
import type { TrackId } from '@/domain/tracks';
import { deriveSeed } from '@/domain/data-engineer/dataset';
import type { AttemptDoc } from './db';
import { col, db } from './db';
import { env } from './env';
import { loadProfileQuestionBank } from './profile-question-bank';

type ProfileId = Extract<TrackId, 'full-stack' | 'ai-engineer'>;

/** Gera prova privada determinística para um perfil A8, sem expor gabarito nem rubricas. */
export async function generatePrivateProfileExam(profile: ProfileId, attemptId: string): Promise<GeneratedExam> {
  const bank = await loadProfileQuestionBank(profile);
  return {
    ...generateExam({
      seed: deriveSeed(env().VARIANT_SECRET, `${attemptId}:${bank.version}`),
      profile,
      questionBankVersion: bank.version,
      templates: bank.templates,
    }),
    qualityRubric: bank.qualityRubric,
  };
}

/** Garante a migração segura de tentativas antigas que ainda não tenham prova persistida. */
export async function ensurePrivateProfileExam(attempt: AttemptDoc): Promise<GeneratedExam> {
  if (attempt.trackId !== 'full-stack' && attempt.trackId !== 'ai-engineer') {
    throw new Error('A prova solicitada não pertence a um perfil A8.');
  }
  if (attempt.privateExam) return attempt.privateExam;

  const database = await db();
  const generated = await generatePrivateProfileExam(attempt.trackId, attempt._id.toHexString());
  const updated = await col.attempts(database).findOneAndUpdate(
    { _id: attempt._id, privateExam: { $exists: false } },
    { $set: { privateExam: generated, updatedAt: new Date() } },
    { returnDocument: 'after' },
  );
  const persisted = updated ?? await col.attempts(database).findOne({ _id: attempt._id });
  if (!persisted?.privateExam) throw new Error('Não foi possível persistir a prova privada do perfil.');
  return persisted.privateExam;
}
