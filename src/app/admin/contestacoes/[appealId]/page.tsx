import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Header } from '@/components/Header';
import { ActionForm } from '@/components/ActionForm';
import { recordAppealReview } from '@/app/appeal-actions';
import { getAppealForReview } from '@/server/appeals';
import { NotFoundError } from '@/server/learning';
import { requireAdmin } from '@/server/session';

export const dynamic = 'force-dynamic';

const LABEL = { aprovar: 'Aprovar', reprovar: 'Reprovar', anular: 'Anular' } as const;

export default async function Revisao({ params }: PageProps<'/admin/contestacoes/[appealId]'>) {
  const { appealId } = await params;
  const session = await requireAdmin();
  const { appeal, decision } = await getAppealForReview(session, appealId).catch(error => { if (error instanceof NotFoundError) notFound(); throw error; });
  return <><Header /><main>
    <p className="small"><Link href="/admin/contestacoes">← Fila de contestações</Link></p>
    <h1>Revisão humana</h1>
    <section className="card"><h2>Decisão original: {LABEL[decision.decision.outcome]}</h2>
      <p>{decision.decision.reason}</p>
      <p><b>Nota:</b> {decision.score.total} / 100</p>
      {decision.decision.evidence.length > 0 && <ul>{decision.decision.evidence.map((item, index) => <li key={index}>{item.detail}</li>)}</ul>}
    </section>
    <section className="card"><h2>Contestação do aluno</h2><p>{appeal.reason}</p></section>
    {appeal.review ? <section className="card" aria-label="Revisão concluída"><h2>Revisão concluída: {LABEL[appeal.review.outcome]}</h2><p>{appeal.review.reason}</p></section>
      : <section className="card" aria-label="Registrar revisão"><h2>Registrar revisão</h2>
        <ActionForm action={recordAppealReview} submit="Registrar revisão humana">
          <input type="hidden" name="appealId" value={appealId} />
          <label>Resultado após revisão<select name="outcome" defaultValue={decision.decision.outcome} required>
            {Object.entries(LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <label>Justificativa<textarea name="reason" minLength={20} maxLength={2000} required rows={5} /></label>
        </ActionForm>
      </section>}
  </main></>;
}
