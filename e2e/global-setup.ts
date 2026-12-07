import { randomBytes } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { seedAdmin } from '../scripts/seed-admin';

/** Banco de E2E limpo + administrador com senha aleatória (só para esta execução). */
export default async function globalSetup() {
  const uri = process.env.MONGODB_URI;
  if (!uri || !process.env.SESSION_SECRET || !process.env.VARIANT_SECRET) throw new Error('E2E precisa de MONGODB_URI, SESSION_SECRET e VARIANT_SECRET');
  const dbName = process.env.MONGODB_DB ?? 'dataproof_e2e';
  process.env.MONGODB_DB = dbName;
  const client = await new MongoClient(uri).connect();
  await client.db(dbName).dropDatabase();
  await client.close();
  process.env.E2E_ADMIN_EMAIL = 'admin-e2e@example.test';
  process.env.E2E_ADMIN_PASSWORD = randomBytes(18).toString('base64url');
  await seedAdmin(uri, dbName, process.env.E2E_ADMIN_EMAIL, process.env.E2E_ADMIN_PASSWORD);
}
