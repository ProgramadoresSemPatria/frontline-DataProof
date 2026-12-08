import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { MongoClient } from 'mongodb';
import { seedAdmin } from '../scripts/seed-admin';
import { TWO_FACES_Y4M } from '../playwright.config';

/** Vídeo .y4m (formato da câmera falsa do Chrome) a partir da foto com dois rostos. Requer ffmpeg no PATH. */
function twoFacesVideo() {
  mkdirSync(dirname(TWO_FACES_Y4M), { recursive: true });
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-loop', '1', '-i', 'e2e/fixtures/dois-rostos.jpg', '-t', '2', '-r', '10', '-pix_fmt', 'yuv420p', '-vf', 'scale=640:480', TWO_FACES_Y4M]);
}

/** Banco de E2E limpo + administrador com senha aleatória (só para esta execução). */
export default async function globalSetup() {
  const uri = process.env.MONGODB_URI;
  if (!uri || !process.env.SESSION_SECRET || !process.env.VARIANT_SECRET) throw new Error('E2E precisa de MONGODB_URI, SESSION_SECRET e VARIANT_SECRET');
  const dbName = process.env.MONGODB_DB ?? 'dataproof_e2e';
  process.env.MONGODB_DB = dbName;
  twoFacesVideo();
  const client = await new MongoClient(uri).connect();
  await client.db(dbName).dropDatabase();
  await client.close();
  process.env.E2E_ADMIN_EMAIL = 'admin-e2e@example.test';
  process.env.E2E_ADMIN_PASSWORD = randomBytes(18).toString('base64url');
  await seedAdmin(uri, dbName, process.env.E2E_ADMIN_EMAIL, process.env.E2E_ADMIN_PASSWORD);
}
