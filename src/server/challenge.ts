import 'server-only';
import { ObjectId } from 'mongodb';
import { col, db } from './db';
import { env } from './env';
import { getOwnAttempt, PolicyError } from './learning';
import type { Session } from './session';
import { isOpen } from './integrity';
import { isExamLive } from '@/domain/integrity';
import { deriveSeed, generateBatch } from '@/domain/data-engineer/dataset';
import { evaluateSubmission, MAX_FILE_BYTES, toPublicEvaluation, type Submission } from '@/domain/data-engineer/evaluate';

export const EVALUATOR_VERSION = 'data-engineer-saidas-2';
/** Limita os envios enquanto a avaliação completa da prova ainda está em desenvolvimento. */
export const MAX_SUBMISSIONS = 10;

/** Lote da variante desta tentativa. Derivado da semente secreta: nunca vai para o repositório. */
export async function datasetFor(session: Session, attemptId: string) {
  const attempt = await getOwnAttempt(session, attemptId);
  if (attempt.trackId !== 'data-engineer') throw new PolicyError('Desafio disponível só para a trilha Data Engineer.');
  const own = attempt.userId.equals(session.userId);
  if (own && isOpen(attempt) && !isExamLive(attempt, new Date())) throw new PolicyError('Inicie a prova no modo prova para acessar o desafio.');
  return { attempt, csv: generateBatch(deriveSeed(env().VARIANT_SECRET, attempt._id.toHexString())) };
}

export async function submitOutputs(session: Session, attemptId: string, files: Record<keyof Submission['run1'] | `rerun_${keyof Submission['run1']}`, File | null>) {
  const { attempt, csv } = await datasetFor(session, attemptId);
  if (!attempt.userId.equals(session.userId)) throw new PolicyError('Só o aluno envia a própria entrega.');
  if (attempt.state !== 'in_progress') throw new PolicyError('Esta tentativa não aceita novos envios.');
  const d = await db();
  if (await col.submissions(d).countDocuments({ attemptId: attempt._id }) >= MAX_SUBMISSIONS) throw new PolicyError(`Limite de ${MAX_SUBMISSIONS} envios atingido.`);
  const sizes: Record<string, number> = {};
  const read = async (k: string, f: File | null) => {
    if (!f || f.size === 0) return '';
    sizes[k] = f.size;
    // Lê no máximo o limite + 1 byte: arquivo grande demais vira falha do critério de esquema sem ocupar memória.
    return f.slice(0, MAX_FILE_BYTES + 1).text();
  };
  const submission: Submission = {
    run1: { clean: await read('clean', files.clean), dailyRevenue: await read('dailyRevenue', files.dailyRevenue) },
    rerun: { clean: await read('rerun_clean', files.rerun_clean), dailyRevenue: await read('rerun_dailyRevenue', files.rerun_dailyRevenue) },
  };
  const evaluation = evaluateSubmission(csv, submission);
  const doc = { _id: new ObjectId(), attemptId: attempt._id, userId: session.userId, sizes, evaluation, evaluatorVersion: EVALUATOR_VERSION, createdAt: new Date() };
  await col.submissions(d).insertOne(doc);
  return doc;
}

export async function latestSubmission(attemptId: ObjectId) {
  const submission = await col.submissions(await db()).find({ attemptId }).sort({ createdAt: -1 }).limit(1).next();
  return submission ? { ...submission, evaluation: toPublicEvaluation(submission.evaluation) } : null;
}
export async function submissionCount(attemptId: ObjectId) {
  return col.submissions(await db()).countDocuments({ attemptId });
}
