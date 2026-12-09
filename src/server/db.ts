import 'server-only';
import { MongoClient, type Binary, type Db, type ObjectId } from 'mongodb';
import { env } from './env';
import type { AttemptState } from '@/domain/attempt';
import type { Evaluation } from '@/domain/data-engineer/evaluate';
import type { Decision, InterviewQuestions } from '@/domain/decision';
import type { DefenseEvaluation } from '@/domain/defense-evaluation';
import type { QualityAssessment } from '@/domain/decision-readiness';
import type { ScoreResult } from '@/domain/scoring';
import type { TrackId } from '@/domain/tracks';
import { RETENTION_DAYS, type IntegrityEventType } from '@/domain/integrity';

export type Role = 'student' | 'admin';
export type UserDoc = { _id: ObjectId; email: string; name: string; passwordHash: string; role: Role; createdAt: Date };
/** `consent`: aceite LGPD versionado; `examSession`: sessão de prova atual (só uma por vez). */
export type AttemptDoc = { _id: ObjectId; userId: ObjectId; trackId: TrackId; trackVersion: number; state: AttemptState; active: boolean; createdAt: Date; updatedAt: Date; consent?: { version: string; acceptedAt: Date }; examSession?: { id: string; seenAt: Date }; integrityQuota?: { events?: number; photos?: number }; defenseAnsweredIndices?: number[]; submissionReservation?: { id: ObjectId; expiresAt: Date }; defenseStartedAt?: Date; defenseReopenedAt?: Date };
export type VideoDoc = { _id: ObjectId; trackId: TrackId; blockId: string; title: string; youtubeId: string; status: 'active' | 'unavailable'; addedBy: ObjectId; createdAt: Date };
/** Marca autodeclarada: registra progresso, nunca pontos. */
export type VideoProgressDoc = { _id: ObjectId; attemptId: ObjectId; userId: ObjectId; videoId: ObjectId; watchedAt: Date };

/** Envio das saídas do desafio Data Engineer (avaliação preliminar; execução isolada pendente — P10). */
export type SubmissionDoc = { _id: ObjectId; attemptId: ObjectId; userId: ObjectId; sizes: Record<string, number>; excerpts?: { file: string; text: string }[]; interviewQuestions?: InterviewQuestions; interviewPromptVersion?: string; defenseEvaluation?: DefenseEvaluation; qualityAssessment?: QualityAssessment; evaluation: Evaluation; evaluatorVersion: string; createdAt: Date };
/** Registro auditável: decisões são imutáveis; uma por tentativa. */
export type DecisionDoc = { _id: ObjectId; attemptId: ObjectId; submissionId: ObjectId; userId: ObjectId; decision: Decision; score: ScoreResult; signals: string[]; integrityIndex: number; createdAt: Date };
/** Contestação única por decisão; a revisão não altera o registro da IA. */
export type AppealDoc = { _id: ObjectId; decisionId: ObjectId; kind?: 'expired_defense'; attemptId: ObjectId; userId: ObjectId; reason: string; createdAt: Date; review?: { outcome: Decision['outcome'] | 'nova_defesa'; reason: string; reviewerId: ObjectId; reviewedAt: Date } };
/** O áudio não é salvo. A transcrição expira em sete dias; o índice respondido permanece na entrega. */
export type DefenseAnswerDoc = { _id: ObjectId; submissionId: ObjectId; attemptId: ObjectId; userId: ObjectId; questionIndex: 0 | 1; status: 'processing' | 'complete'; transcript?: string; createdAt: Date; expiresAt: Date };
/** Evento de integridade; `at` é carimbado pelo servidor. */
export type IntegrityEventDoc = { _id: ObjectId; attemptId: ObjectId; userId: ObjectId; type: IntegrityEventType; durationMs?: number; evidence?: string; origin: 'app' | 'navegador'; at: Date };
/** Foto pequena (JPEG) tirada só no momento de um alerta de rosto. */
export type IntegrityPhotoDoc = { _id: ObjectId; attemptId: ObjectId; userId: ObjectId; type: IntegrityEventType; at: Date; data: Binary };

const g = globalThis as unknown as { __mongo?: Promise<MongoClient> };

export async function db(): Promise<Db> {
  // Falha de conexão não fica guardada: a próxima chamada tenta de novo.
  g.__mongo ??= new MongoClient(env().MONGODB_URI).connect().catch((error) => {
    g.__mongo = undefined;
    throw error;
  });
  const d = (await g.__mongo).db(env().MONGODB_DB);
  await ensureIndexes(d);
  return d;
}

export const col = {
  users: (d: Db) => d.collection<UserDoc>('users'),
  attempts: (d: Db) => d.collection<AttemptDoc>('attempts'),
  videos: (d: Db) => d.collection<VideoDoc>('videos'),
  videoProgress: (d: Db) => d.collection<VideoProgressDoc>('videoProgress'),
  submissions: (d: Db) => d.collection<SubmissionDoc>('submissions'),
  decisions: (d: Db) => d.collection<DecisionDoc>('decisions'),
  appeals: (d: Db) => d.collection<AppealDoc>('appeals'),
  defenseAnswers: (d: Db) => d.collection<DefenseAnswerDoc>('defenseAnswers'),
  integrityEvents: (d: Db) => d.collection<IntegrityEventDoc>('integrityEvents'),
  integrityPhotos: (d: Db) => d.collection<IntegrityPhotoDoc>('integrityPhotos'),
};

let indexed: Promise<void> | null = null;
function ensureIndexes(d: Db) {
  indexed ??= (async () => {
    await col.users(d).createIndex({ email: 1 }, { unique: true });
    await col.attempts(d).createIndex({ userId: 1, createdAt: -1 });
    // Uma tentativa ativa por aluno e trilha; o aluno pode abrir outra depois de concluir.
    await col.attempts(d).createIndex({ userId: 1, trackId: 1 }, { unique: true, partialFilterExpression: { active: true } });
    await col.videos(d).createIndex({ trackId: 1, blockId: 1 });
    await col.videoProgress(d).createIndex({ attemptId: 1, videoId: 1 }, { unique: true });
    await col.submissions(d).createIndex({ attemptId: 1, createdAt: -1 });
    await col.decisions(d).createIndex({ attemptId: 1 }, { unique: true });
    await col.appeals(d).createIndex({ decisionId: 1 }, { unique: true });
    await col.defenseAnswers(d).createIndex({ attemptId: 1, questionIndex: 1 }, { unique: true });
    await col.defenseAnswers(d).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    await col.integrityEvents(d).createIndex({ attemptId: 1, at: 1 });
    await col.integrityPhotos(d).createIndex({ attemptId: 1, at: 1 });
    // Retenção (LGPD): o próprio MongoDB apaga eventos e fotos após RETENTION_DAYS (índice TTL só em `at`).
    const ttl = { expireAfterSeconds: RETENTION_DAYS * 24 * 60 * 60 };
    await col.integrityEvents(d).createIndex({ at: 1 }, ttl);
    await col.integrityPhotos(d).createIndex({ at: 1 }, ttl);
  })().catch((error) => {
    indexed = null;
    throw error;
  });
  return indexed;
}
