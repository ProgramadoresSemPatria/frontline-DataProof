import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Header } from '@/components/Header';
import { ActionForm } from '@/components/ActionForm';
import { DisqualificationAppealCard } from '@/components/DisqualificationAppealCard';
import { FinalizeDecision } from '@/components/FinalizeDecision';
import { issueCredentialAction } from '@/app/credential-actions';
import { contestDecision, requestReviewForExpiredDefense } from '@/app/appeal-actions';
import { canRequestDefenseReview, getOwnAppeal } from '@/server/appeals';
import { getAttemptDecision, getDefenseReadiness } from '@/server/decision';
import { getOwnCredentialStatus } from '@/server/credential';
import { SERVER_DECISION_MODEL } from '@/domain/decision';
import { getOwnAttempt, NotFoundError } from '@/server/learning';
import { requireUser } from '@/server/session';

export const dynamic = 'force-dynamic';

const LABEL = {
  aprovar: 'Aprovada',
  reprovar: 'Reprovada',
  anular: 'Anulada',
  nova_defesa: 'Nova defesa autorizada',
  manter_desclassificacao: 'Desclassificação mantida',
  nova_tentativa: 'Nova tentativa autorizada',
} as const;

export default async function Resultado({ params }: PageProps<'/tentativas/[id]/resultado'>) {
  const { id } = await params;
  const session = await requireUser();
  const attempt = await getOwnAttempt(session, id).catch(error => { if (error instanceof NotFoundError) notFound(); throw error; });
  if (attempt.state === 'disqualified') {
    const appeal = await getOwnAppeal(session, id);
    return <><Header /><main className="challenge-page">
      <p className="small"><Link href={`/tentativas/${id}`}>← Voltar à trilha</Link></p>
      <h1>Resultado da tentativa</h1>
      <section className="card" role="alert"><h2>Tentativa desclassificada</h2>
        <p>A tentativa foi encerrada por evento de integridade durante a prova.</p>
      </section>
      <DisqualificationAppealCard attemptId={id} appeal={appeal} canContest={attempt.userId.equals(session.userId)} />
    </main></>;
  }
  const [record, latestAppeal] = await Promise.all([getAttemptDecision(session, id), getOwnAppeal(session, id)]);
  const appeal = record && latestAppeal?.kind === 'expired_defense' ? null : latestAppeal;
  const own = attempt.userId.equals(session.userId);
  const [defenseStatus, reviewAvailable, certificate] = await Promise.all([
    !record && own && getDefenseReadiness(attempt),
    !record && own && !appeal && canRequestDefenseReview(session, id),
    record && own ? getOwnCredentialStatus(session, id) : null,
  ]);
  const decisionLabel = record?.decision.model === SERVER_DECISION_MODEL
    ? (appeal?.review ? 'Resultado original' : 'Resultado final')
    : (appeal?.review ? 'Decisão original da IA' : 'Decisão da IA');
  return <><Header /><main className="challenge-page">
    <p className="small"><Link href={`/tentativas/${id}`}>← Voltar à trilha</Link></p>
    <h1>Resultado da tentativa</h1>
    {!record ? <section className="card" aria-label="Resultado pendente"><h2>Decisão pendente</h2>
      {defenseStatus === 'missing_material' ? <p>Faltam trechos da entrega para realizar a entrevista. A prova continua enviada e a decisão permanece pendente.</p>
        : defenseStatus === 'evaluated' ? <FinalizeDecision attemptId={id} />
        : <p>Esta tentativa aguarda a correção da prova e a avaliação da entrevista.</p>}
      {appeal?.kind === 'expired_defense' && (appeal.review ? <p role="status">Nova defesa autorizada. <Link href={`/tentativas/${id}/defesa`}>Responder novamente</Link>.</p>
        : <p role="status">Seu pedido está em revisão humana.</p>)}
      {reviewAvailable && <><p>As transcrições expiraram antes da avaliação. Uma pessoa pode autorizar nova defesa; o áudio anterior não foi guardado.</p>
        <ActionForm action={requestReviewForExpiredDefense} submit="Solicitar revisão humana"><input type="hidden" name="attemptId" value={id} /></ActionForm></>}
    </section> : <>
      <section className="card" aria-label={decisionLabel}>
        <div className="spread"><h2>{decisionLabel}: {LABEL[record.decision.outcome]}</h2><span className="tag">{record.score.total} / 100</span></div>
        <p>{record.decision.reason}</p>
        {record.decision.evidence.length > 0 && <><h3>Evidências</h3><ul>{record.decision.evidence.map((item, index) => <li key={index}>{item.detail}</li>)}</ul></>}
        <p className="small muted">Decisão registrada em {record.createdAt.toLocaleString('pt-BR')}.{!appeal && ' Você pode pedir revisão humana.'}</p>
      </section>
      {certificate && certificate.status !== 'ineligible' && <section className="card" aria-label="Certificado">
        <h2>Seu certificado</h2>
        {certificate.status === 'eligible' && <ActionForm action={issueCredentialAction} submit="Emitir certificado">
          <input type="hidden" name="attemptId" value={id} />
        </ActionForm>}
        {certificate.status === 'issued' && <Link className="btn" href={`/verify/${certificate.id}`}>Ver certificado</Link>}
        {certificate.status === 'unavailable' && <p role="status">A emissão de certificados está indisponível neste ambiente.</p>}
      </section>}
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
