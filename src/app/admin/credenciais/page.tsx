import Link from 'next/link';
import { Header } from '@/components/Header';
import { ActionForm } from '@/components/ActionForm';
import { revokeCredentialAction } from '@/app/credential-actions';
import { col, db } from '@/server/db';
import { requireAdmin } from '@/server/session';

export const dynamic = 'force-dynamic';

export default async function Credenciais() {
  await requireAdmin();
  const credentials = await col.credentials(await db()).find().sort({ createdAt: -1 }).limit(50).toArray();
  return <><Header /><main>
    <p><Link href="/admin">← Administração</Link></p>
    <h1>Credenciais emitidas</h1>
    <p className="muted small">Revogações são permanentes. A credencial assinada continua disponível para conferência.</p>
    {credentials.length === 0 ? <p className="muted">Nenhuma credencial emitida.</p> : credentials.map((credential) => {
      const id = credential._id.toHexString();
      return <section className="card" key={id} aria-label={`Credencial ${id}`}>
        <div className="spread">
          <div>
            <h2 style={{ marginTop: 0 }}>Credencial {id}</h2>
            <p className="small">Tentativa: {credential.attemptId.toHexString()}</p>
            <p className="small">Emitida em {credential.createdAt.toLocaleString('pt-BR')}</p>
          </div>
          <span className={`tag ${credential.status === 'active' ? 'ok' : 'bad'}`}>
            {credential.status === 'active' ? 'Ativa' : 'Revogada'}
          </span>
        </div>
        <p><Link href={`/verify/${id}`}>Abrir verificação pública →</Link></p>
        {credential.status === 'active' ? <ActionForm action={revokeCredentialAction} submit="Revogar credencial">
          <input type="hidden" name="credentialId" value={id} />
          <label>Motivo da revogação
            <textarea name="reason" minLength={20} maxLength={1000} required rows={3} />
          </label>
        </ActionForm> : <p className="muted small">Revogada em {credential.revokedAt?.toLocaleString('pt-BR') ?? 'data indisponível'}.</p>}
      </section>;
    })}
  </main></>;
}
