import 'server-only';
import { MongoClient, type Db, type ObjectId } from 'mongodb';
import { env } from './env';
import type { AttemptState } from '@/domain/attempt';
import type { Evaluation } from '@/domain/data-engineer/evaluate';
import type { TrackId } from '@/domain/tracks';

export type Role = 'student' | 'admin';
export type UserDoc = { _id: ObjectId; email: string; name: string; passwordHash: string; role: Role; createdAt: Date };
export type AttemptDoc = { _id: ObjectId; userId: ObjectId; trackId: TrackId; trackVersion: number; state: AttemptState; active: boolean; createdAt: Date; updatedAt: Date };
export type VideoDoc = { _id: ObjectId; trackId: TrackId; blockId: string; title: string; youtubeId: string; status: 'active' | 'unavailable'; addedBy: ObjectId; createdAt: Date };
/** Marca autodeclarada: registra progresso, nunca pontos. */
export type VideoProgressDoc = { _id: ObjectId; attemptId: ObjectId; userId: ObjectId; videoId: ObjectId; watchedAt: Date };

/** Envio das saídas do desafio Data Engineer (avaliação preliminar; execução isolada pendente — P10). */
export type SubmissionDoc = { _id: ObjectId; attemptId: ObjectId; userId: ObjectId; sizes: Record<string, number>; evaluation: Evaluation; evaluatorVersion: string; createdAt: Date };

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
  })().catch((error) => {
    indexed = null;
    throw error;
  });
  return indexed;
}
