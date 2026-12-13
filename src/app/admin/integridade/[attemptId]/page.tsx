import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Header } from '@/components/Header';
import { AutoRefresh } from '@/components/AutoRefresh';
import { requireAdmin } from '@/server/session';
import { getOwnAttempt, NotFoundError } from '@/server/learning';
import { EVENT_LABELS, integrityIndex } from '@/domain/integrity';
import { listCheckInPhotos, listEvents, listPhotos } from '@/server/integrity';
import { CHECKIN_LABELS } from '@/domain/checkin';
import '@/styles/admin.css';

export const dynamic = 'force-dynamic';

/** Faixa visual do índice (0–100, maior é melhor). Só cor; não é decisão. */
const band = (i: number) => (i >= 90 ? 'ad-ok' : i >= 70 ? 'ad-warn' : 'ad-bad');

export default async function Detalhe({ params }: PageProps<'/admin/integridade/[attemptId]'>) {
  const session = await requireAdmin();
  const { attemptId } = await params;
  const attempt = await getOwnAttempt(session, attemptId).catch(e => { if (e instanceof NotFoundError) notFound(); throw e; });
  const [events, photos, checkIn] = await Promise.all([listEvents(attempt._id), listPhotos(attempt._id), listCheckInPhotos(attempt._id)]);
  const counts = Object.entries(Object.groupBy(events, e => e.type)).map(([t, l]) => [t as keyof typeof EVENT_LABELS, l?.length ?? 0] as const);
  const index = integrityIndex(events);
  return (<><Header /><main className="ad">
    <AutoRefresh ms={5_000} />
    <p className="small ad-back"><Link href="/admin/integridade">← Integridade</Link></p>
    <div className="ad-head">
      <div className="ad-head-text">
        <h1>Tentativa <span className="ad-h1-id">{attemptId.slice(-6)}</span></h1>
      </div>
    </div>
    <section className={`card ad-panel ad-summary ${band(index)}`}>
      <div className="ad-index">
        <p>Índice de integridade: <strong>{index}</strong></p>
        <span className="ad-meter ad-meter-lg" aria-hidden="true"><span style={{ width: `${index}%` }} /></span>
      </div>
      <div className="ad-counts">
        <h2>Contagem por tipo</h2>
        {counts.length === 0 ? <p className="muted">Nenhum evento.</p> : <ul>{counts.map(([t, n]) => <li key={t}><span>{EVENT_LABELS[t]}:</span> <span className="ad-mono">{n}</span></li>)}</ul>}
      </div>
    </section>
    <h2 className="ad-h2">Check-in ({checkIn.length} de 2)</h2>
    {checkIn.length === 0 ? <p className="muted ad-empty">Check-in não realizado.</p> : <div className="ad-photos">
      {checkIn.map(p => <figure key={p.kind} className="ad-photo">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/admin/integridade/${attemptId}/checkin/${p.kind}`} alt={`Check-in: ${CHECKIN_LABELS[p.kind]}`} width={200} />
        <figcaption className="small muted">{CHECKIN_LABELS[p.kind]} · <span className="ad-mono">{p.at.toLocaleTimeString('pt-BR')}</span></figcaption></figure>)}
    </div>}
    <h2 className="ad-h2">Linha do tempo</h2>
    {events.length === 0 ? <p className="muted ad-empty">Nenhum evento.</p> : <div className="table-scroll"><table className="ad-table ad-timeline"><thead><tr><th>Evento</th><th>Hora</th><th>Duração</th><th>Origem</th><th>Evidência</th></tr></thead><tbody>
      {events.map(e => <tr key={e._id.toHexString()}><td className="ad-strong">{EVENT_LABELS[e.type]}</td><td className="small ad-mono">{e.at.toLocaleTimeString('pt-BR')}</td>
        <td className="small ad-mono ad-dim">{e.durationMs !== undefined ? `${Math.round(e.durationMs / 1000)} s` : '—'}</td><td className="small ad-dim">{e.origin}</td><td className="small ad-dim ad-evidence">{e.evidence ?? '—'}</td></tr>)}
    </tbody></table></div>}
    <h2 className="ad-h2">Fotos ({photos.length})</h2>
    {photos.length === 0 ? <p className="muted ad-empty">Nenhuma foto.</p> : <div className="ad-photos">
      {photos.map(p => <figure key={p._id.toHexString()} className="ad-photo">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/admin/integridade/${attemptId}/fotos/${p._id.toHexString()}`} alt={`${EVENT_LABELS[p.type]} às ${p.at.toLocaleTimeString('pt-BR')}`} width={160} />
        <figcaption className="small muted">{EVENT_LABELS[p.type]} · <span className="ad-mono">{p.at.toLocaleTimeString('pt-BR')}</span></figcaption></figure>)}
    </div>}
  </main></>);
}
