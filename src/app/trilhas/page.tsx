import Link from 'next/link';
import { Header } from '@/components/Header';
import { TRACKS } from '@/domain/tracks';
import { STATE_LABEL } from '@/domain/attempt';
import { requireUser } from '@/server/session';
import { listOwnAttempts } from '@/server/learning';
import { startTrack } from '@/app/track-actions';

export const dynamic = 'force-dynamic';

export default async function Trilhas() {
  const session = await requireUser();
  const attempts = await listOwnAttempts(session);
  return (<><Header /><main>
    <h1>Trilhas</h1>
    <p className="muted">Escolha uma trilha por tentativa. Você pode iniciar outra depois.</p>
    <div className="grid">
      {TRACKS.map(t => {
        const active = attempts.find(a => a.trackId === t.id && a.active);
        return (
          <section key={t.id} className="card" data-track={t.id}>
            <div className="spread"><h3>{t.title}</h3><span className={`tag ${t.status === 'available' ? 'ok' : ''}`}>{t.status === 'available' ? 'Disponível' : 'Em preparação'}</span></div>
            <p className="muted small">{t.summary}</p>
            <p className="small"><b>Desafio:</b> {t.challenge}</p>
            <p className="small muted">{t.blocks.length} blocos</p>
            {active ? <Link className="btn" href={`/tentativas/${active._id.toHexString()}`}>Continuar</Link>
              : t.status === 'available' ? <form action={startTrack}><input type="hidden" name="trackId" value={t.id} /><button>Iniciar tentativa</button></form>
              : <button disabled>Em breve</button>}
          </section>
        );
      })}
    </div>
    {attempts.length > 0 && (<>
      <h2>Suas tentativas</h2>
      <ul className="plain">{attempts.map(a => (
        <li key={a._id.toHexString()} className="spread"><Link href={`/tentativas/${a._id.toHexString()}`}>{TRACKS.find(t => t.id === a.trackId)?.title}</Link><span className="tag">{STATE_LABEL[a.state]}</span></li>
      ))}</ul>
    </>)}
  </main></>);
}
