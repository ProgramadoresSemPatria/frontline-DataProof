import Link from 'next/link';
import { Header } from '@/components/Header';
import { listPendingAppeals } from '@/server/appeals';
import { requireAdmin } from '@/server/session';

export const dynamic = 'force-dynamic';

export default async function Contestacoes() {
  const session = await requireAdmin();
  const appeals = await listPendingAppeals(session);
  return <><Header /><main>
    <p className="small"><Link href="/admin">← Administração</Link></p>
    <h1>Contestações para revisão</h1>
    {appeals.length === 0 ? <p className="card">Nenhuma contestação aguardando revisão.</p> : <ul className="plain">
      {appeals.map(appeal => <li className="card" key={appeal._id.toHexString()}>
        <p className="small muted">Recebida em {appeal.createdAt.toLocaleString('pt-BR')}</p>
        {appeal.kind === 'expired_defense' && <p><b>Defesa sem avaliação:</b> transcrições expiradas.</p>}
        {appeal.kind === 'disqualification' && <p><b>Desclassificação por integridade:</b> contestação do aluno.</p>}
        <p>{appeal.reason}</p>
        <Link href={`/admin/contestacoes/${appeal._id.toHexString()}`}>Revisar contestação</Link>
      </li>)}
    </ul>}
  </main></>;
}
