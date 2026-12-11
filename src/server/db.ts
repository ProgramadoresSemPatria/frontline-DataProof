import 'server-only';
import { attachDatabasePool } from '@vercel/functions';
import { MongoClient, type Binary, type Db, type MongoClientOptions, type ObjectId } from 'mongodb';
import { env } from './env';
import type { AttemptState } from '@/domain/attempt';
import type { Evaluation } from '@/domain/data-engineer/evaluate';
import type { GeneratedExam } from '@/domain/question-generator';
import type { DataEngineerQuestionBank, ProfileQuestionBank } from '@/domain/data-engineer/question-bank-contract';
import type { CandidateAnswers } from '@/domain/contracts';
import type { GradedCorrection } from '@/domain/ai-correction';
import type { TrackId } from '@/domain/tracks';
import type { SignedBadge } from '@/domain/credential';
import type { PublicCredentialKey } from './credential-crypto';
import { RETENTION_DAYS, type IntegrityEventType } from '@/domain/integrity';

export type Role = 'student' | 'admin';
export type UserDoc = { _id: ObjectId; email: string; name: string; passwordHash: string; role: Role; createdAt: Date };
/** `consent`: aceite LGPD versionado; `examSession`: sessão de prova atual (só uma por vez). */
export type AttemptDoc = {
  _id: ObjectId;
  userId: ObjectId;
  trackId: TrackId;
  trackVersion: number;
  state: AttemptState;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
  consent?: { version: string; acceptedAt: Date };
  examSession?: { id: string; seenAt: Date };
  integrityQuota?: { events?: number; photos?: number };
  privateExam?: GeneratedExam;
  candidateAnswers?: CandidateAnswers;
  submittedAt?: Date;
  disqualification?: { reason: 'trocou_aba' | 'saiu_tela_cheia'; at: Date; durationMs?: number; eventId: ObjectId };
};
export type VideoDoc = { _id: ObjectId; trackId: TrackId; blockId: string; title: string; youtubeId: string; status: 'active' | 'unavailable'; addedBy: ObjectId; createdAt: Date };
/** Marca autodeclarada: registra progresso, nunca pontos. */
export type VideoProgressDoc = { _id: ObjectId; attemptId: ObjectId; userId: ObjectId; videoId: ObjectId; watchedAt: Date };

/** Envio das saídas do desafio Data Engineer (avaliação preliminar; execução isolada pendente — P10). */
export type SubmissionDoc = { _id: ObjectId; attemptId: ObjectId; userId: ObjectId; sizes: Record<string, number>; evaluation: Evaluation; evaluatorVersion: string; createdAt: Date };
/** Evento de integridade; `at` é carimbado pelo servidor. */
export type IntegrityEventDoc = { _id: ObjectId; attemptId: ObjectId; userId: ObjectId; type: IntegrityEventType; durationMs?: number; evidence?: string; origin: 'app' | 'navegador'; at: Date };
/** Foto pequena (JPEG) tirada só no momento de um alerta de rosto. */
export type IntegrityPhotoDoc = { _id: ObjectId; attemptId: ObjectId; userId: ObjectId; type: IntegrityEventType; at: Date; data: Binary };
export type DataEngineerQuestionBankDoc = DataEngineerQuestionBank & { _id: 'data-engineer'; updatedAt: Date };
export type ProfileQuestionBankDoc = ProfileQuestionBank & { _id: 'full-stack' | 'ai-engineer'; updatedAt: Date };
/** Resultado reservado da correção A7; _id igual ao da tentativa impede cobrança duplicada. */
export type AiCorrectionDoc = {
  _id: ObjectId;
  userId: ObjectId;
  status: 'pending' | 'completed' | 'error';
  model: string;
  promptVersion: string;
  grade?: GradedCorrection;
  usage?: { inputTokens: number; outputTokens: number };
  createdAt: Date;
  updatedAt: Date;
};
export type AiBudgetDoc = { _id: 'a7'; requests: number };
export type CredentialDoc = { _id: ObjectId; attemptId: ObjectId; userId: ObjectId; credential: SignedBadge;
  publicKey: PublicCredentialKey; policyVersion: string; status: 'active' | 'revoked'; createdAt: Date;
  revokedAt?: Date; revokedBy?: ObjectId; revocationReason?: string };

const g = globalThis as unknown as { __mongo?: Promise<MongoClient> };

// Opções calibradas para Vercel Fluid Compute e MongoDB Atlas (libera conexões ociosas antes da suspensão).
const MONGO_OPTIONS: MongoClientOptions = {
  maxPoolSize: 10,
  minPoolSize: 0,
  maxIdleTimeMS: 10_000,
  serverSelectionTimeoutMS: 5_000,
  connectTimeoutMS: 10_000,
};

function getClient(): Promise<MongoClient> {
  // Falha de conexão não fica guardada: a próxima chamada tenta de novo.
  if (!g.__mongo) {
    const client = new MongoClient(env().MONGODB_URI, MONGO_OPTIONS);
    attachDatabasePool(client);
    g.__mongo = client.connect().catch(async (error) => {
      g.__mongo = undefined;
      await client.close().catch(() => {});
      throw error;
    });
  }
  return g.__mongo;
}

export async function db(): Promise<Db> {
  const d = (await getClient()).db(env().MONGODB_DB);
  await ensureIndexes(d);
  return d;
}

/** Verifica rapidamente a conectividade com o MongoDB (usado por /api/health). */
export async function pingDb(): Promise<void> {
  await (await getClient()).db(env().MONGODB_DB).command({ ping: 1 });
}

/** Fecha a conexão compartilhada em comandos de manutenção e validação. */
export async function closeDb() {
  const client = g.__mongo;
  g.__mongo = undefined;
  indexed = null;
  if (client) await (await client).close();
}

export const col = {
  users: (d: Db) => d.collection<UserDoc>('users'),
  attempts: (d: Db) => d.collection<AttemptDoc>('attempts'),
  videos: (d: Db) => d.collection<VideoDoc>('videos'),
  videoProgress: (d: Db) => d.collection<VideoProgressDoc>('videoProgress'),
  submissions: (d: Db) => d.collection<SubmissionDoc>('submissions'),
  integrityEvents: (d: Db) => d.collection<IntegrityEventDoc>('integrityEvents'),
  integrityPhotos: (d: Db) => d.collection<IntegrityPhotoDoc>('integrityPhotos'),
  questionBanks: (d: Db) => d.collection<DataEngineerQuestionBankDoc | ProfileQuestionBankDoc>('questionBanks'),
  aiCorrections: (d: Db) => d.collection<AiCorrectionDoc>('aiCorrections'),
  aiBudget: (d: Db) => d.collection<AiBudgetDoc>('aiBudget'),
  credentials: (d: Db) => d.collection<CredentialDoc>('credentials'),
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
    await col.integrityEvents(d).createIndex({ attemptId: 1, at: 1 });
    await col.integrityPhotos(d).createIndex({ attemptId: 1, at: 1 });
    await col.credentials(d).createIndex({ attemptId: 1 }, { unique: true });
    await col.credentials(d).createIndex({ 'credential.id': 1 }, { unique: true });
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
