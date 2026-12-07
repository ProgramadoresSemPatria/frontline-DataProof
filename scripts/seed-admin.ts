/** Cria ou atualiza uma conta administradora (usado pelo `npm run db:seed` e pelo E2E). */
import { MongoClient, ObjectId } from 'mongodb';
import bcrypt from 'bcryptjs';

export async function seedAdmin(uri: string, dbName: string, email: string, password: string) {
  if (password.length < 10) throw new Error('SEED_ADMIN_PASSWORD precisa de ao menos 10 caracteres');
  const client = await new MongoClient(uri).connect();
  try {
    const users = client.db(dbName).collection('users');
    await users.createIndex({ email: 1 }, { unique: true });
    await users.updateOne(
      { email: email.trim().toLowerCase() },
      { $set: { role: 'admin', passwordHash: await bcrypt.hash(password, 12) }, $setOnInsert: { _id: new ObjectId(), name: 'Administrador', createdAt: new Date() } },
      { upsert: true },
    );
  } finally {
    await client.close();
  }
}
