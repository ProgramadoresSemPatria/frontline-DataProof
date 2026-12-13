import Link from 'next/link';
import { Header } from '@/components/Header';
import { requireAdmin } from '@/server/session';
import { listFlaggedAttempts } from '@/server/integrity';
import '@/styles/admin.css';

export const dynamic = 'force-dynamic';

/** Faixa visual do índice (0–100, maior é melhor). Só cor; não é decisão. */
const band = (i: number) => (i >= 90 ? 'ad-ok' : i >= 70 ? 'ad-warn' : 'ad-bad');

export default async function Integridade() {
  await requireAdmin();
  const rows = await listFlaggedAttempts();
  return (<><Header /><main className="ad">
    <div className="ad-head">
      <div className="ad-head-text">
        <h1>Integridade das provas</h1>
        <p className="muted small">Os eventos são sinais para revisão humana, não decisão automática.</p>
      </div>
    </div>
    {rows.length === 0 ? <p className="muted ad-empty">Nenhuma tentativa com eventos.</p> : <div className="table-scroll"><table className="ad-table"><thead><tr><th>Aluno</th><th>Trilha</th><th>Índice</th><th>Eventos</th><th>Último</th><th></th></tr></thead><tbody>
      {rows.map(r => <tr key={r.attemptId}><td className="ad-strong">{r.student}</td><td className="small ad-dim">{r.track}</td>
        <td><span className={`ad-score ${band(r.index)}`}><span className="ad-score-num">{r.index}</span><span className="ad-meter" aria-hidden="true"><span style={{ width: `${r.index}%` }} /></span></span></td>
        <td className="ad-mono">{r.count}</td><td className="small ad-mono ad-dim">{r.last.toLocaleString('pt-BR')}</td>
        <td className="ad-actions"><Link className="ad-row-link" href={`/admin/integridade/${r.attemptId}`}>Detalhes</Link></td></tr>)}
    </tbody></table></div>}
  </main></>);
}
