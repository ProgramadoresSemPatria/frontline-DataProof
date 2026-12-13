import Link from 'next/link';
import { Header } from '@/components/Header';
import { STATE_TONE } from '@/components/stateTone';
import { Icon } from '@/components/landing/Icons';
import { TRACKS } from '@/domain/tracks';
import { STATE_LABEL } from '@/domain/attempt';
import { listRecentAttemptsForAdmin } from '@/server/learning';
import '@/styles/admin.css';

export const dynamic = 'force-dynamic';

export default async function Admin() {
  const attempts = await listRecentAttemptsForAdmin();
  return (
    <>
      <Header />
      <main className="ad">
        <div className="ad-head">
          <div className="ad-head-text">
            <h1>Administração</h1>
          </div>
          <div className="ad-shortcuts">
            <p><Link href="/admin/integridade"><Icon name="shield-check" className="ad-ic" />Integridade das provas →</Link></p>
            <p><Link href="/admin/contestacoes"><Icon name="users" className="ad-ic" />Contestações para revisão →</Link></p>
            <p><Link href="/admin/credenciais"><Icon name="key" className="ad-ic" />Credenciais emitidas →</Link></p>
            {process.env.ADMIN_INSIGHTS_ENABLED === '1' && <p><Link href="/admin/indicadores"><Icon name="activity" className="ad-ic" />Indicadores das trilhas →</Link></p>}
          </div>
        </div>
        <h2 className="ad-h2">Tentativas recentes</h2>
        {attempts.length === 0 ? (
          <p className="muted ad-empty">Nenhuma tentativa.</p>
        ) : (
          <div className="table-scroll">
            <table className="ad-table">
              <thead>
                <tr>
                  <th>Trilha</th>
                  <th>Estado</th>
                  <th>Criada</th>
                </tr>
              </thead>
              <tbody>
                {attempts.map((attempt) => (
                  <tr key={attempt._id.toHexString()}>
                    <td className="ad-strong">{TRACKS.find((track) => track.id === attempt.trackId)?.title}</td>
                    <td><span className={`tag ${STATE_TONE[attempt.state] ?? ''}`}>{STATE_LABEL[attempt.state]}</span></td>
                    <td className="small ad-mono ad-dim">{attempt.createdAt.toLocaleString('pt-BR')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </>
  );
}
