import Link from 'next/link';
import { ActionForm } from '@/components/ActionForm';
import { contestDisqualification } from '@/app/appeal-actions';
import type { AppealDoc } from '@/server/db';

const REVIEW_LABEL = {
  manter_desclassificacao: 'Desclassificação mantida',
  nova_tentativa: 'Nova tentativa autorizada',
} as const;

type Props = {
  attemptId: string;
  appeal: AppealDoc | null;
  canContest: boolean;
};

/** Exibe o formulário ou o andamento da contestação de uma tentativa desclassificada por integridade. */
export function DisqualificationAppealCard({ attemptId, appeal, canContest }: Props) {
  if (appeal?.kind === 'disqualification') {
    const outcome = appeal.review?.outcome;
    const label = outcome && outcome in REVIEW_LABEL
      ? REVIEW_LABEL[outcome as keyof typeof REVIEW_LABEL]
      : null;
    return (
      <section className="card" aria-label="Contestação da desclassificação">
        <h2>{label ? `Resultado após revisão humana: ${label}` : 'Contestação em revisão'}</h2>
        <p><b>Sua contestação:</b> {appeal.reason}</p>
        {appeal.review ? (
          <>
            <p>{appeal.review.reason}</p>
            <p className="small muted">Revisado em {appeal.review.reviewedAt.toLocaleString('pt-BR')}.</p>
            {outcome === 'nova_tentativa' && (
              <p style={{ marginBottom: 0 }}>
                <Link className="btn" href="/trilhas">Iniciar nova tentativa</Link>
              </p>
            )}
          </>
        ) : (
          <p className="small muted">Uma pessoa da equipe vai analisar os registros de integridade e responder à sua contestação.</p>
        )}
      </section>
    );
  }
  if (!canContest) return null;
  return (
    <section className="card" aria-label="Contestar desclassificação">
      <h2>Contestar desclassificação</h2>
      <p className="small muted">Se a desclassificação ocorreu por engano ou problema técnico, explique o ocorrido para revisão humana.</p>
      <ActionForm action={contestDisqualification} submit="Enviar contestação">
        <input type="hidden" name="attemptId" value={attemptId} />
        <label>
          Motivo da contestação
          <textarea name="reason" minLength={20} maxLength={2000} required rows={5} />
        </label>
      </ActionForm>
    </section>
  );
}
