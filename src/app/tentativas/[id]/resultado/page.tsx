import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Header } from '@/components/Header';
import { ActionForm } from '@/components/ActionForm';
import { contestDecision } from '@/app/appeal-actions';
import { getOwnAppeal } from '@/server/appeals';
import { getAttemptDecision } from '@/server/decision';
import { getOwnAttempt, NotFoundError } from '@/server/learning';
import { requireUser } from '@/server/session';

export const dynamic = 'force-dynamic';

const LABEL = { aprovar: 'Aprovada', reprovar: 'Reprovada', anular: 'Anulada' } as const;

export default async function Resultado({ params }: PageProps<'/tentativas/[id]/resultado'>) {
  const { id } = await params;
  const session = await requireUser();
  const attempt = await getOwnAttempt(session, id).catch(error => { if (error instanceof NotFoundError) notFound(); throw error; });
  const [record, appeal] = await Promise.all([getAttemptDecision(session, id), getOwnAppeal(session, id)]);
  const own = attempt.userId.equals(session.userId);
  return <><Header /><main>
    <p className="small"><Link href={`/tentativas/${id}`}>← Voltar à trilha</Link></p>
    <h1>Resultado da tentativa</h1>
    {!record ? <section className="card" aria-label="Resultado pendente"><h2>Decisão pendente</h2>
      <p>A nota e a revisão técnica ainda não estão completas. O resultado aparecerá aqui quando a avaliação terminar.</p>
    </section> : <>
      <section className="card" aria-label="Decisão da IA">
        <div className="spread"><h2>{appeal?.review ? 'Decisão original da IA' : 'Decisão da IA'}: {LABEL[record.decision.outcome]}</h2><span className="tag">{record.score.total} / 100</span></div>
        <p>{record.decision.reason}</p>
        {record.decision.evidence.length > 0 && <><h3>Evidências</h3><ul>{record.decision.evidence.map((item, index) => <li key={index}>{item.detail}</li>)}</ul></>}
        <p className="small muted">Decisão registrada em {record.createdAt.toLocaleString('pt-BR')}.{!appeal && ' Você pode pedir revisão humana.'}</p>
      </section>
      {appeal ? <section className="card" aria-label="Contestação">
        <h2>{appeal.review ? `Resultado após revisão humana: ${LABEL[appeal.review.outcome]}` : 'Contestação em revisão'}</h2>
        <p><b>Sua contestação:</b> {appeal.reason}</p>
        {appeal.review ? <><p>{appeal.review.reason}</p>
          <p className="small muted">Revisado em {appeal.review.reviewedAt.toLocaleString('pt-BR')}.</p></> : <p>Uma pessoa da equipe vai revisar sua contestação.</p>}
      </section> : own && <section className="card" aria-label="Contestar decisão"><h2>Contestar decisão</h2>
        <p className="small muted">Explique o ponto que precisa de revisão. Uma pessoa analisará a decisão e as evidências.</p>
        <ActionForm action={contestDecision} submit="Enviar contestação">
          <input type="hidden" name="attemptId" value={id} />
          <label>Motivo da contestação<textarea name="reason" minLength={20} maxLength={2000} required rows={5} /></label>
        </ActionForm>
      </section>}
    </>}
  </main></>;
}
