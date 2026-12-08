import Link from 'next/link';
import { Header } from '@/components/Header';
import { requireAdmin } from '@/server/session';
import { listFlaggedAttempts } from '@/server/integrity';

export const dynamic = 'force-dynamic';

export default async function Integridade() {
  await requireAdmin();
  const rows = await listFlaggedAttempts();
  return (<><Header /><main>
    <h1>Integridade das provas</h1>
    <p className="muted small">Os eventos são sinais para revisão humana, não decisão automática.</p>
    {rows.length === 0 ? <p className="muted">Nenhuma tentativa com eventos.</p> : <div className="table-scroll"><table><thead><tr><th>Aluno</th><th>Trilha</th><th>Índice</th><th>Eventos</th><th>Último</th><th></th></tr></thead><tbody>
      {rows.map(r => <tr key={r.attemptId}><td>{r.student}</td><td className="small">{r.track}</td><td>{r.index}</td><td>{r.count}</td><td className="small">{r.last.toLocaleString('pt-BR')}</td>
        <td><Link href={`/admin/integridade/${r.attemptId}`}>Detalhes</Link></td></tr>)}
    </tbody></table></div>}
  </main></>);
}
