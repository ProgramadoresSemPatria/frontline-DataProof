import Link from 'next/link';
import { Header } from '@/components/Header';
import { TRACKS } from '@/domain/tracks';
import { STATE_LABEL } from '@/domain/attempt';
import { listRecentAttemptsForAdmin } from '@/server/learning';

export const dynamic = 'force-dynamic';

export default async function Admin() {
  const attempts = await listRecentAttemptsForAdmin();
  return (
    <>
      <Header />
      <main>
        <h1>Administração</h1>
        <p><Link href="/admin/integridade">Integridade das provas →</Link></p>
        <p><Link href="/admin/contestacoes">Contestações para revisão →</Link></p>
        <p><Link href="/admin/credenciais">Credenciais emitidas →</Link></p>
        {process.env.ADMIN_INSIGHTS_ENABLED === '1' && <p><Link href="/admin/indicadores">Indicadores das trilhas →</Link></p>}
        <h2>Tentativas recentes</h2>
      {attempts.length === 0 ? (
        <p className="muted">Nenhuma tentativa.</p>
      ) : (
        <table>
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
                <td>{TRACKS.find((track) => track.id === attempt.trackId)?.title}</td>
                <td>{STATE_LABEL[attempt.state]}</td>
                <td className="small">{attempt.createdAt.toLocaleString('pt-BR')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      </main>
    </>
  );
}
