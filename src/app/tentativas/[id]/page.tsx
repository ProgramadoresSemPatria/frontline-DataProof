import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Header } from '@/components/Header';
import { STATE_LABEL } from '@/domain/attempt';
import { hasDefense } from '@/domain/tracks';
import { COMPONENT_LABEL, DEFAULT_POLICY, type Component } from '@/domain/scoring';
import { requireUser } from '@/server/session';
import { NotFoundError, attemptSummary, getOwnAttempt } from '@/server/learning';
import './tentativa.css';

export const dynamic = 'force-dynamic';

export default async function Tentativa({ params }: PageProps<'/tentativas/[id]'>) {
  const { id } = await params;
  const session = await requireUser();
  const attempt = await getOwnAttempt(session, id).catch(e => { if (e instanceof NotFoundError) notFound(); throw e; });
  const s = await attemptSummary(attempt);
  const decided = ['approved', 'failed', 'awaiting_review'].includes(attempt.state);
  const canResumeDefense = attempt.userId.equals(session.userId) && hasDefense(attempt.trackId) && attempt.state === 'submitted';

  return (<><Header /><main className="attempt-page"><div className="attempt-shell">
    <Link className="attempt-back" href="/trilhas">← Voltar aos Paths</Link>
    <header className="attempt-intro">
      <div><p className="attempt-eyebrow">SUA TENTATIVA · TRILHA VERSÃO {s.track.version}</p><h1>{s.track.title}</h1><p className="attempt-summary">Acompanhe sua prova e continue de onde parou.</p></div>
      <span className="attempt-status">{STATE_LABEL[attempt.state]}</span>
    </header>

    <section className="attempt-feature" aria-labelledby="attempt-challenge-title">
      <div><p className="attempt-eyebrow">PRÓXIMO PASSO</p><h2 id="attempt-challenge-title">Desafio prático</h2><p>{s.track.challenge}</p></div>
      <Link className="attempt-action" href={`/tentativas/${id}/instrucoes`}>Abrir desafio <span aria-hidden="true">↗</span></Link>
    </section>

    {canResumeDefense && <section className="attempt-feature" aria-labelledby="attempt-defense-title">
      <div><h2 id="attempt-defense-title">Entrevista com IA</h2><p>Explique as decisões que tomou na prova.</p></div>
      <div className="stack">
        <Link className="attempt-action" href={`/tentativas/${id}/defesa`}>Abrir entrevista <span aria-hidden="true">↗</span></Link>
        <Link href={`/tentativas/${id}/resultado`}>Ver resultado e contestação</Link>
      </div>
    </section>}

    {decided && <section className="attempt-feature" aria-labelledby="attempt-result-title">
      <div><p className="attempt-eyebrow">RESULTADO</p><h2 id="attempt-result-title">Tentativa {STATE_LABEL[attempt.state].toLowerCase()}</h2><p>A decisão foi registrada. Veja a nota, as evidências e a contestação.</p></div>
      <Link className="attempt-action" href={`/tentativas/${id}/resultado`}>Ver resultado <span aria-hidden="true">↗</span></Link>
    </section>}

    <section className="attempt-score" aria-labelledby="attempt-score-title">
      <div><p className="attempt-eyebrow">AVALIAÇÃO</p><h2 id="attempt-score-title">Como a nota é calculada</h2></div>
      <ul>{(Object.keys(DEFAULT_POLICY.weights) as Component[]).map(c => <li key={c}><span>{COMPONENT_LABEL[c]}</span><strong>Peso {DEFAULT_POLICY.weights[c]}</strong></li>)}</ul>
    </section>
    <p className="attempt-policy">Política de nota aprovada: corte de {DEFAULT_POLICY.passScore}/100 e mínimo de 50% em cada componente.</p>

    <section className="attempt-blocks" aria-labelledby="attempt-blocks-title"><p className="attempt-eyebrow">CONTEÚDO DA TRILHA</p><h2 id="attempt-blocks-title">Blocos</h2>
      <ol>{s.blocks.map((b, i) => <li key={b.id} data-block={b.id}><span className="attempt-block-index">{String(i + 1).padStart(2, '0')}</span><div><h3>{b.title}</h3><p>{b.objective}</p></div></li>)}</ol>
    </section>
  </div></main></>);
}
