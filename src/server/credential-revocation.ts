import 'server-only';
import { z } from 'zod';
import { col, db, type CredentialDoc } from './db';
import { NotFoundError, PolicyError, toId } from './learning';
import type { Session } from './session';

const reasonSchema = z.string().trim().min(20).max(1000);

/** Revogação local e definitiva. A credencial assinada e sua chave pública permanecem armazenadas. */
export async function revokeCredential(session: Session, credentialId: string, reason: string): Promise<CredentialDoc> {
  const parsed = reasonSchema.safeParse(reason);
  if (!parsed.success) throw new PolicyError('Informe um motivo de 20 a 1000 caracteres.');
  const id = toId(credentialId);
  if (!id) throw new NotFoundError();

  const database = await db();
  const admin = await col.users(database).findOne({ _id: session.userId }, { projection: { role: 1 } });
  if (admin?.role !== 'admin') throw new PolicyError('Só administradores podem revogar credenciais.');

  const credentials = col.credentials(database);
  await credentials.updateOne({ _id: id, status: 'active' }, { $set: {
    status: 'revoked', revokedAt: new Date(), revokedBy: session.userId, revocationReason: parsed.data,
  } });
  const saved = await credentials.findOne({ _id: id });
  if (!saved) throw new NotFoundError();
  return saved;
}
