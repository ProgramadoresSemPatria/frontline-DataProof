import Link from 'next/link';
import { Header } from '@/components/Header';
import { ActionForm } from '@/components/ActionForm';
import { revokeCredentialAction } from '@/app/credential-actions';
import { col, db } from '@/server/db';
import { requireAdmin } from '@/server/session';
import '@/styles/admin.css';

export const dynamic = 'force-dynamic';

export default async function Credenciais() {
  await requireAdmin();
  const credentials = await col.credentials(await db()).find().sort({ createdAt: -1 }).limit(50).toArray();
  return <><Header /><main className="ad">
    <p className="small ad-back"><Link href="/admin">← Administração</Link></p>
    <div className="ad-head">
      <div className="ad-head-text">
        <h1>Credenciais emitidas</h1>
        <p className="muted small">Revogações são permanentes. A credencial assinada continua disponível para conferência.</p>
      </div>
    </div>
    {credentials.length === 0 ? <p className="muted ad-empty">Nenhuma credencial emitida.</p> : <div className="ad-creds">{credentials.map((credential) => {
      const id = credential._id.toHexString();
      const active = credential.status === 'active';
      return <section className={`card ad-cred ${active ? 'ad-cred--active' : 'ad-cred--revoked'}`} key={id} aria-label={`Credencial ${id}`}>
        <div className="spread ad-cred-top">
          <div className="ad-cred-meta">
            <h2 className="ad-cred-title">Credencial <span className="ad-mono">{id}</span></h2>
            <p className="small">Tentativa: <span className="ad-mono">{credential.attemptId.toHexString()}</span></p>
            <p className="small">Emitida em <span className="ad-mono">{credential.createdAt.toLocaleString('pt-BR')}</span></p>
          </div>
          <span className={`tag ${active ? 'ok' : 'bad'}`}>
            {active ? 'Ativa' : 'Revogada'}
          </span>
        </div>
        <p className="ad-cred-link"><Link href={`/verify/${id}`}>Abrir verificação pública →</Link></p>
        {active ? <ActionForm action={revokeCredentialAction} submit="Revogar credencial" className="ad-revoke">
          <input type="hidden" name="credentialId" value={id} />
          <label>Motivo da revogação
            <textarea name="reason" minLength={20} maxLength={1000} required rows={3} />
          </label>
        </ActionForm> : <p className="muted small ad-cred-revoked">Revogada em {credential.revokedAt?.toLocaleString('pt-BR') ?? 'data indisponível'}.</p>}
      </section>;
    })}</div>}
  </main></>;
}
