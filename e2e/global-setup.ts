import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { MongoClient } from 'mongodb';
import { seedAdmin } from '../scripts/seed-admin';
import { persistDataEngineerQuestionBank, seedDataEngineerQuestionBank } from '../scripts/data-engineer-question-bank-seed';
import { persistProfileQuestionBank } from '../scripts/profile-question-bank-seed';
import { E2E_DB_NAME, TWO_FACES_Y4M } from '../playwright.config';
import { createSyntheticDataEngineerQuestionBank, createSyntheticProfileQuestionBank } from './fixtures/question-bank';

/** Vídeo .y4m (formato da câmera falsa do Chrome) a partir da foto com dois rostos. Requer ffmpeg no PATH. */
function twoFacesVideo() {
  mkdirSync(dirname(TWO_FACES_Y4M), { recursive: true });
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-loop', '1', '-i', 'e2e/fixtures/dois-rostos.jpg', '-t', '2', '-r', '10', '-pix_fmt', 'yuv420p', '-vf', 'scale=640:480', TWO_FACES_Y4M]);
}

/** Banco de E2E limpo + administrador com senha aleatória (só para esta execução). */
export default async function globalSetup() {
  const uri = process.env.MONGODB_URI;
  if (!uri || !process.env.SESSION_SECRET || !process.env.VARIANT_SECRET) throw new Error('E2E precisa de MONGODB_URI, SESSION_SECRET e VARIANT_SECRET');
  // Banco fixo e isolado: nunca reutiliza MONGODB_DB, que pode apontar para dados reais.
  const dbName = E2E_DB_NAME;
  process.env.MONGODB_DB = dbName;
  twoFacesVideo();
  const client = await new MongoClient(uri).connect();
  await client.db(dbName).dropDatabase();
  await client.close();
  process.env.E2E_ADMIN_EMAIL = 'admin-e2e@example.test';
  process.env.E2E_ADMIN_PASSWORD = randomBytes(18).toString('base64url');
  await seedAdmin(uri, dbName, process.env.E2E_ADMIN_EMAIL, process.env.E2E_ADMIN_PASSWORD);
  const sourcePath = process.env.DATA_ENGINEER_QUESTION_BANK_SOURCE_PATH
    ?? process.env.DATA_ENGINEER_QUESTION_BANK_PATH
    ?? '.private/data-engineer-question-bank.json';
  if (process.env.E2E_OPENAI_LIVE === '1') {
    await persistDataEngineerQuestionBank({ uri, dbName, bank: createSyntheticDataEngineerQuestionBank() });
  } else if (existsSync(sourcePath)) {
    await seedDataEngineerQuestionBank({ uri, dbName, sourcePath });
  } else if (process.env.CI === 'true') {
    await persistDataEngineerQuestionBank({ uri, dbName, bank: createSyntheticDataEngineerQuestionBank() });
  } else {
    throw new Error(`Fonte privada ausente em "${sourcePath}". Importe-a no MongoDB antes do E2E.`);
  }
  for (const profile of ['full-stack', 'ai-engineer'] as const) {
    await persistProfileQuestionBank({ uri, dbName, profile, bank: createSyntheticProfileQuestionBank(profile) });
  }
}
