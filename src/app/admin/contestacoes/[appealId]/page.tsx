import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Header } from '@/components/Header';
import { ActionForm } from '@/components/ActionForm';
import { recordAppealReview } from '@/app/appeal-actions';
import { getAppealForReview } from '@/server/appeals';
import { EVENT_LABELS } from '@/domain/integrity';
import { NotFoundError } from '@/server/learning';
import { requireAdmin } from '@/server/session';

export const dynamic = 'force-dynamic';

const LABEL = {
  aprovar: 'Aprovar',
  reprovar: 'Reprovar',
  anular: 'Anular',
  nova_defesa: 'Nova defesa autorizada',
  manter_desclassificacao: 'Manter desclassificação',
  nova_tentativa: 'Autorizar nova tentativa',
} as const;

export default async function Revisao({ params }: PageProps<'/admin/contestacoes/[appealId]'>) {
  const { appealId } = await params;
  const session = await requireAdmin();
  const { appeal, decision, attempt } = await getAppealForReview(session, appealId).catch(error => { if (error instanceof NotFoundError) notFound(); throw error; });
  const isDisqualification = appeal.kind === 'disqualification';
  const isExpiredDefense = appeal.kind === 'expired_defense';
  return <><Header /><main>
    <p className="small"><Link href="/admin/contestacoes">← Fila de contestações</Link></p>
    <h1>Revisão humana</h1>
    {decision ? <section className="card"><h2>Decisão original: {LABEL[decision.decision.outcome]}</h2>
      <p>{decision.decision.reason}</p>
      <p><b>Nota:</b> {decision.score.total} / 100</p>
      {decision.decision.evidence.length > 0 && <ul>{decision.decision.evidence.map((item, index) => <li key={index}>{item.detail}</li>)}</ul>}
    </section> : isDisqualification ? <section className="card"><h2>Desclassificação por integridade</h2>
      <p><b>Evento registrado:</b> {attempt?.disqualification ? EVENT_LABELS[attempt.disqualification.reason] : 'Desclassificação por integridade'}.</p>
      {attempt?.disqualification && <p className="small muted">Registrada em {attempt.disqualification.at.toLocaleString('pt-BR')}.</p>}
      <p style={{ marginBottom: 0 }}><Link href={`/admin/integridade/${appeal.attemptId.toHexString()}`}>Ver eventos de integridade da tentativa</Link></p>
    </section> : <section className="card"><h2>Defesa sem avaliação</h2><p>As transcrições expiraram antes da avaliação. O áudio não foi guardado; não há base para atribuir nota à defesa. A revisão pode autorizar novas respostas.</p></section>}
    <section className="card"><h2>Contestação do aluno</h2><p>{appeal.reason}</p></section>
    {appeal.review ? <section className="card" aria-label="Revisão concluída"><h2>Revisão concluída: {LABEL[appeal.review.outcome]}</h2><p>{appeal.review.reason}</p></section>
      : <section className="card" aria-label="Registrar revisão"><h2>Registrar revisão</h2>
        {decision && !decision.score.passed && <p className="notice small">A nota não atingiu os critérios da política. Esta revisão não pode aprovar a tentativa.</p>}
        <ActionForm action={recordAppealReview} submit="Registrar revisão humana">
          <input type="hidden" name="appealId" value={appealId} />
          <label>Resultado após revisão<select name="outcome" defaultValue="" required>
            <option value="" disabled>Selecione um resultado</option>
            {Object.entries(LABEL).filter(([value]) => isDisqualification
              ? value === 'manter_desclassificacao' || value === 'nova_tentativa'
              : isExpiredDefense
                ? value === 'nova_defesa'
                : (value === 'aprovar' || value === 'reprovar' || value === 'anular') && (value !== 'aprovar' || Boolean(decision?.score.passed))
            ).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <label>Justificativa<textarea name="reason" minLength={20} maxLength={2000} required rows={5} /></label>
        </ActionForm>
      </section>}
  </main></>;
}
