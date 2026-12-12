import Link from 'next/link';
import { Header } from '@/components/Header';
import { TRACKS } from '@/domain/tracks';
import { STATE_LABEL } from '@/domain/attempt';
import { requireUser } from '@/server/session';
import { listOwnAttempts } from '@/server/learning';
import { startTrack } from '@/app/track-actions';
import { isQuestionBankReady } from '@/server/data-engineer-exam';
import './trilhas.css';

export const dynamic = 'force-dynamic';

export default async function Trilhas({ searchParams }: PageProps<'/trilhas'>) {
  const session = await requireUser();
  const [attempts, readiness, query] = await Promise.all([
    listOwnAttempts(session), Promise.all(TRACKS.map(t => isQuestionBankReady(t.id))), searchParams,
  ]);
  return (<><Header /><main className="tracks-page">
    <div className="tracks-shell">
    <div className="tracks-intro">
      <p className="tracks-eyebrow">SEU PRÓXIMO PASSO</p>
      <h1>Escolha seu <em>Path.</em></h1>
      <p>Três caminhos para mostrar o que você sabe fazer. Escolha um para começar; você pode explorar os outros depois.</p>
    </div>
    {query.banco === 'indisponivel' && <p className="tracks-notice" role="status">O banco de questões deste Path ainda não está disponível. Escolha outro Path ou tente mais tarde.</p>}
    <div className="tracks-grid">
      {TRACKS.map((t, index) => {
        const active = attempts.find(a => a.trackId === t.id && a.active);
        const available = t.status === 'available' && readiness[index];
        return (
          <section key={t.id} className="tracks-card" data-track={t.id}>
            <div className="tracks-card-top"><span className="tracks-card-index">0{index + 1} / 0{TRACKS.length}</span><span className={`tracks-status ${available || active?.privateExam ? 'is-available' : ''}`}>{active?.privateExam ? 'Em andamento' : available ? 'Disponível' : 'Em preparação'}</span></div>
            <div className="tracks-card-copy"><h2>{t.title}</h2><p className="tracks-summary">{t.summary}</p><p className="tracks-challenge"><span>O DESAFIO</span>{t.challenge}</p></div>
            <div className="tracks-card-bottom"><span className="tracks-blocks">{t.blocks.length} blocos</span>
              {active ? <Link className="tracks-action" href={`/tentativas/${active._id.toHexString()}`}>Continuar <span aria-hidden="true">↗</span></Link>
                : available ? <form action={startTrack}><input type="hidden" name="trackId" value={t.id} /><button className="tracks-action">Iniciar tentativa <span aria-hidden="true">↗</span></button></form>
                : <button className="tracks-action" disabled>Em breve</button>}
            </div>
          </section>
        );
      })}
    </div>
    {attempts.length > 0 && (<section className="tracks-attempts">
      <div className="tracks-attempts-heading"><p className="tracks-eyebrow">SEU HISTÓRICO</p><h2>Suas tentativas</h2></div>
      <ul>{attempts.map(a => (
        <li key={a._id.toHexString()}><Link href={`/tentativas/${a._id.toHexString()}`}>{TRACKS.find(t => t.id === a.trackId)?.title} <span aria-hidden="true">↗</span></Link><span className="tracks-attempt-state">{STATE_LABEL[a.state]}</span></li>
      ))}</ul>
    </section>)}
    </div>
  </main></>);
}
