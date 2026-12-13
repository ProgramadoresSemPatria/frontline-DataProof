import 'server-only';
import { MongoServerError, ObjectId } from 'mongodb';
import { col, db, type AiCorrectionDoc } from './db';
import { env } from './env';
import { AI_MODEL, aiPromptVersion, requestAiCorrection } from './ai-grading';
import { loadDataEngineerQuestionBank } from './data-engineer-question-bank';
import { loadProfileQuestionBank } from './profile-question-bank';
import { normalizeAiCorrectionStatus, storedStatusesOf, transitionAiCorrection } from '@/domain/ai-correction-status';

/** Teto conservador do projeto: 20 chamadas, uma por tentativa, inclusive falhas cobradas. */
export const A7_MAX_AUTOMATIC_CALLS = 20;

async function reserveAiCall(database: Awaited<ReturnType<typeof db>>) {
  try {
    await col.aiBudget(database).updateOne(
      { _id: 'a7', requests: { $lt: A7_MAX_AUTOMATIC_CALLS } },
      { $inc: { requests: 1 } },
      { upsert: true },
    );
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) throw new Error('O limite de chamadas A7 foi atingido.');
    throw error;
  }
}

/**
 * Corrige a prova enviada. Idempotente: correção concluída é devolvida sem nova chamada,
 * e correção em andamento não é duplicada. Falha da API ou da infraestrutura vira `infra_failure`,
 * que não reprova o aluno; uma nova chamada reabre a correção (`infra_failure → queued`) e processa de novo.
 */
export async function correctSubmittedAttempt(attemptId: ObjectId): Promise<AiCorrectionDoc> {
  const database = await db();
  const attempt = await col.attempts(database).findOne({ _id: attemptId, state: 'submitted' });
  if (!attempt?.privateExam || !attempt.candidateAnswers) throw new Error('Tentativa enviada sem prova ou respostas privadas.');
  if (attempt.privateExam.profile !== attempt.trackId) throw new Error('A prova privada não corresponde à trilha da tentativa.');

  const existing = await col.aiCorrections(database).findOne({ _id: attemptId });
  if (existing) {
    if (normalizeAiCorrectionStatus(existing.status) !== 'infra_failure') return existing;
    // Reabre só quem ainda está em falha: duas chamadas simultâneas não processam duas vezes.
    const reopened = await col.aiCorrections(database).findOneAndUpdate(
      { _id: attemptId, status: { $in: storedStatusesOf('infra_failure') } },
      { $set: { status: transitionAiCorrection(existing.status, 'queued'), model: AI_MODEL,
        promptVersion: aiPromptVersion(attempt.trackId), updatedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!reopened) return (await col.aiCorrections(database).findOne({ _id: attemptId }))!;
  } else {
    const now = new Date();
    const queued: AiCorrectionDoc = {
      _id: attemptId, userId: attempt.userId, status: 'queued',
      model: AI_MODEL, promptVersion: aiPromptVersion(attempt.trackId), createdAt: now, updatedAt: now,
    };
    try {
      await col.aiCorrections(database).insertOne(queued);
    } catch (error) {
      if (error instanceof MongoServerError && error.code === 11000) {
        return (await col.aiCorrections(database).findOne({ _id: attemptId }))!;
      }
      throw error;
    }
  }

  try {
    const apiKey = env().OPENAI_API_KEY ?? '';
    if (!apiKey.trim()) throw new Error('A chave OpenAI não está configurada.');
    let privateExam = attempt.privateExam;
    if (!privateExam.qualityRubric) {
      const bank = attempt.trackId === 'data-engineer'
        ? await loadDataEngineerQuestionBank()
        : await loadProfileQuestionBank(attempt.trackId);
      if (bank.version !== privateExam.questionBankVersion || !bank.qualityRubric) {
        throw new Error('Rubrica privada de qualidade indisponível para a versão da prova.');
      }
      privateExam = { ...privateExam, qualityRubric: bank.qualityRubric };
    }
    await reserveAiCall(database);
    const { grade, usage } = await requestAiCorrection(privateExam, attempt.candidateAnswers, apiKey);
    await col.aiCorrections(database).updateOne(
      { _id: attemptId, status: { $in: storedStatusesOf('queued') } },
      { $set: { status: transitionAiCorrection('queued', 'completed'), grade, usage, updatedAt: new Date() } },
    );
  } catch {
    // Falha da API/infra: recuperável, sem reprovação. Não registra corpo da resposta, chave, código ou rubrica.
    await col.aiCorrections(database).updateOne(
      { _id: attemptId, status: { $in: storedStatusesOf('queued') } },
      { $set: { status: transitionAiCorrection('queued', 'infra_failure'), updatedAt: new Date() } },
    );
  }
  return (await col.aiCorrections(database).findOne({ _id: attemptId }))!;
}

export async function getAiCorrection(attemptId: ObjectId) {
  return col.aiCorrections(await db()).findOne({ _id: attemptId });
}
