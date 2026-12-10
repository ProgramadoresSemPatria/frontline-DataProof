import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Header } from '@/components/Header';
import { ActionForm } from '@/components/ActionForm';
import { issueCredentialAction } from '@/app/issue-credential-actions';
import { STATE_LABEL } from '@/domain/attempt';
import { COMPONENT_LABEL, DEFAULT_POLICY, type Component } from '@/domain/scoring';
import { requireUser } from '@/server/session';
import { NotFoundError, attemptSummary, getOwnAttempt } from '@/server/learning';
import { toggleWatched } from '@/app/track-actions';
import { col, db } from '@/server/db';
import { canIssueCredential } from '@/server/credential';

export const dynamic = 'force-dynamic';

export default async function Tentativa({ params }: PageProps<'/tentativas/[id]'>) {
  const { id } = await params;
  const session = await requireUser();
  const attempt = await getOwnAttempt(session, id).catch(e => { if (e instanceof NotFoundError) notFound(); throw e; });
  const s = await attemptSummary(attempt);
  const own = attempt.userId.equals(session.userId);
  const database = await db();
  const [decision, credential, latestSubmission] = own ? await Promise.all([
    col.decisions(database).findOne({ attemptId: attempt._id, userId: session.userId }),
    col.credentials(database).findOne({ attemptId: attempt._id }),
    col.submissions(database).find({ attemptId: attempt._id, userId: session.userId }).sort({ createdAt: -1 }).limit(1).next(),
  ]) : [null, null, null];
  const appeal = decision ? await col.appeals(database).find({ attemptId: attempt._id, decisionId: decision._id })
    .sort({ createdAt: -1 }).limit(1).next() : null;
  const canIssue = canIssueCredential(attempt, decision, latestSubmission, appeal);
  const outcome = appeal?.review?.outcome ?? decision?.decision.outcome;
  const decisionLabel = appeal && !appeal.review ? 'Em revisão' :
    outcome === 'aprovar' ? 'Aprovada' : outcome === 'reprovar' ? 'Reprovada' :
      outcome === 'anular' ? 'Anulada' : STATE_LABEL[attempt.state];
  return (<><Header /><main>
    <div className="spread"><div><h1>{s.track.title}</h1><p className="muted small">Trilha versão {s.track.version}</p></div><span className="tag">{decisionLabel}</span></div>
    <div className="grid">
      <section className="card"><h3>Vídeos</h3><p><b>{s.watchedCount}</b> de {s.videoCount} marcados como assistidos</p><p className="muted small">Marcação feita por você. Registra progresso, não vale pontos.</p></section>
      <section className="card"><h3>Como a nota é calculada</h3><ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{(Object.keys(DEFAULT_POLICY.weights) as Component[]).map(c => <li key={c}>{COMPONENT_LABEL[c]}: peso {DEFAULT_POLICY.weights[c]}</li>)}</ul><p className="muted small">Os blocos e vídeos são para estudo e não valem pontos.</p></section>
      <section className="card"><h3>Desafio prático</h3><p className="small">{s.track.challenge}</p><Link className="btn" href={`/tentativas/${id}/desafio`}>Abrir desafio</Link></section>
    </div>
    <p className="notice small">Política de nota aprovada: corte de {DEFAULT_POLICY.passScore}/100 e mínimo de 50% em cada componente.</p>
    {own && credential && <section className="card"><h2>Seu certificado</h2><p>A credencial verificável desta tentativa está disponível.</p><Link className="btn" href={`/verify/${credential._id.toHexString()}`}>Ver certificado</Link></section>}
    {own && !credential && canIssue && <section className="card"><h2>Seu certificado</h2><p>Sua aprovação foi registrada. Emita sua credencial verificável.</p><ActionForm action={issueCredentialAction} submit="Emitir certificado"><input type="hidden" name="attemptId" value={id} /></ActionForm></section>}
    <h2>Blocos</h2>
    {s.blocks.map((b, i) => (
      <section key={b.id} className="card" data-block={b.id}>
        <h3>{i + 1}. {b.title}</h3>
        <p className="muted small">{b.objective}</p>
        {b.videos.length === 0 ? <p className="small muted">Vídeos deste bloco ainda em seleção.</p> : (
          <ul className="plain">{b.videos.map(v => (
            <li key={v.id} className="spread">
              <span>{v.status === 'unavailable' ? <span className="muted">{v.title} (indisponível, aguardando substituição)</span> : <a href={`https://www.youtube.com/watch?v=${v.youtubeId}`} target="_blank" rel="noreferrer">{v.title}</a>}</span>
              {own && <form action={toggleWatched}>
                <input type="hidden" name="attemptId" value={id} /><input type="hidden" name="videoId" value={v.id} /><input type="hidden" name="watched" value={v.watched ? '0' : '1'} />
                <button className={v.watched ? '' : 'ghost'} aria-pressed={v.watched}>{v.watched ? '✓ Assistido' : 'Marcar como assistido'}</button>
              </form>}
            </li>))}
          </ul>)}
      </section>
    ))}
  </main></>);
}
