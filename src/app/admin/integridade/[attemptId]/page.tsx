import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Header } from '@/components/Header';
import { AutoRefresh } from '@/components/AutoRefresh';
import { requireAdmin } from '@/server/session';
import { getOwnAttempt, NotFoundError } from '@/server/learning';
import { EVENT_LABELS, integrityIndex } from '@/domain/integrity';
import { listCheckInPhotos, listEvents, listPhotos } from '@/server/integrity';
import { CHECKIN_LABELS } from '@/domain/checkin';

export const dynamic = 'force-dynamic';

export default async function Detalhe({ params }: PageProps<'/admin/integridade/[attemptId]'>) {
  const session = await requireAdmin();
  const { attemptId } = await params;
  const attempt = await getOwnAttempt(session, attemptId).catch(e => { if (e instanceof NotFoundError) notFound(); throw e; });
  const [events, photos, checkIn] = await Promise.all([listEvents(attempt._id), listPhotos(attempt._id), listCheckInPhotos(attempt._id)]);
  const counts = Object.entries(Object.groupBy(events, e => e.type)).map(([t, l]) => [t as keyof typeof EVENT_LABELS, l?.length ?? 0] as const);
  return (<><Header /><main>
    <AutoRefresh ms={5_000} />
    <p className="small"><Link href="/admin/integridade">← Integridade</Link></p>
    <h1>Tentativa {attemptId.slice(-6)}</h1>
    <p>Índice de integridade: <strong>{integrityIndex(events)}</strong></p>
    <h2>Check-in ({checkIn.length} de 2)</h2>
    {checkIn.length === 0 ? <p className="muted">Check-in não realizado.</p> : <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
      {checkIn.map(p => <figure key={p.kind} style={{ margin: 0 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/admin/integridade/${attemptId}/checkin/${p.kind}`} alt={`Check-in: ${CHECKIN_LABELS[p.kind]}`} width={200} style={{ height: 'auto', borderRadius: 6 }} />
        <figcaption className="small muted">{CHECKIN_LABELS[p.kind]} · {p.at.toLocaleTimeString('pt-BR')}</figcaption></figure>)}
    </div>}
    <h2>Contagem por tipo</h2>
    {counts.length === 0 ? <p className="muted">Nenhum evento.</p> : <ul>{counts.map(([t, n]) => <li key={t}>{EVENT_LABELS[t]}: {n}</li>)}</ul>}
    <h2>Linha do tempo</h2>
    {events.length === 0 ? <p className="muted">Nenhum evento.</p> : <div className="table-scroll"><table><thead><tr><th>Evento</th><th>Hora</th><th>Duração</th><th>Origem</th><th>Evidência</th></tr></thead><tbody>
      {events.map(e => <tr key={e._id.toHexString()}><td>{EVENT_LABELS[e.type]}</td><td className="small">{e.at.toLocaleTimeString('pt-BR')}</td>
        <td className="small">{e.durationMs !== undefined ? `${Math.round(e.durationMs / 1000)} s` : '—'}</td><td className="small">{e.origin}</td><td className="small">{e.evidence ?? '—'}</td></tr>)}
    </tbody></table></div>}
    <h2>Fotos ({photos.length})</h2>
    {photos.length === 0 ? <p className="muted">Nenhuma foto.</p> : <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
      {photos.map(p => <figure key={p._id.toHexString()} style={{ margin: 0 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/admin/integridade/${attemptId}/fotos/${p._id.toHexString()}`} alt={`${EVENT_LABELS[p.type]} às ${p.at.toLocaleTimeString('pt-BR')}`} width={160} style={{ height: 'auto', borderRadius: 6 }} />
        <figcaption className="small muted">{EVENT_LABELS[p.type]} · {p.at.toLocaleTimeString('pt-BR')}</figcaption></figure>)}
    </div>}
  </main></>);
}
