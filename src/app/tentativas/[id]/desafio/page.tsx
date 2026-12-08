import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Header } from '@/components/Header';
import { ActionForm } from '@/components/ActionForm';
import { DEFAULT_POLICY } from '@/domain/scoring';
import { requireUser } from '@/server/session';
import { NotFoundError, getOwnAttempt } from '@/server/learning';
import { MAX_SUBMISSIONS, latestSubmission, submissionCount } from '@/server/challenge';
import { uploadOutputs } from '@/app/submission-actions';

export const dynamic = 'force-dynamic';

const FILES = [
  ['clean', 'Execução 1: clean.csv'], ['dailyRevenue', 'Execução 1: daily_revenue.csv'],
  ['rerun_clean', 'Reexecução: clean.csv'], ['rerun_dailyRevenue', 'Reexecução: daily_revenue.csv'],
] as const;

export default async function Desafio({ params }: PageProps<'/tentativas/[id]/desafio'>) {
  const { id } = await params;
  const session = await requireUser();
  const attempt = await getOwnAttempt(session, id).catch(e => { if (e instanceof NotFoundError) notFound(); throw e; });
  if (attempt.trackId !== 'data-engineer') notFound();
  const [last, count] = await Promise.all([latestSubmission(attempt._id), submissionCount(attempt._id)]);
  const own = attempt.userId.equals(session.userId);
  return (<><Header /><main>
    <p className="small"><Link href={`/tentativas/${id}`}>← Voltar à trilha</Link></p>
    <h1>Desafio: pipeline de vendas</h1>
    <p className="muted">Limpe o lote, remova duplicatas, calcule a receita diária por loja e prove que reexecutar o mesmo lote não duplica registros. O enunciado completo está em <a href="https://github.com/ProgramadoresSemPatria/frontline-DataProof/blob/main/challenges/data-engineer/README.md" target="_blank" rel="noreferrer">challenges/data-engineer</a>.</p>
    <p className="notice small">Nesta versão você envia as <b>saídas</b> do seu pipeline. A execução do seu código em ambiente isolado, a revisão técnica e a defesa ainda serão implementadas. Uso de IA permitido com declaração (regra proposta).</p>
    <section className="card"><h3>1. Baixe o lote da sua tentativa</h3><p className="small muted">Cada tentativa recebe dados diferentes, com dificuldade equivalente.</p><a className="btn" href={`/tentativas/${id}/desafio/lote`} download>Baixar vendas.csv</a></section>
    {own && <section className="card"><h3>2. Envie as saídas</h3><p className="small muted">Envios: {count} de {MAX_SUBMISSIONS}. Cada arquivo até 2 MB.</p>
      <ActionForm action={uploadOutputs} submit="Avaliar saídas">
        <input type="hidden" name="attemptId" value={id} />
        {FILES.map(([name, label]) => <label key={name}>{label}<input type="file" name={name} accept=".csv,text/csv" required /></label>)}
      </ActionForm></section>}
    {last && (<section className="card" aria-label="Avaliação das saídas">
      <div className="spread"><h3>Última avaliação</h3><span className="muted small">{last.createdAt.toLocaleString('pt-BR')} · avaliador {last.evaluatorVersion}</span></div>
      <p><b>Funcionamento: {Math.round(last.evaluation.functionality * 100)}%</b></p>
      <table><thead><tr><th>Critério</th><th>Resultado</th><th>Evidência</th></tr></thead><tbody>
        {last.evaluation.criteria.map(c => <tr key={c.id}><td>{c.label}{last.evaluation.critical.some(k => k.id === c.id) && <> <span className="tag warn">crítico</span></>}</td><td><span className={`tag ${c.passed ? 'ok' : 'bad'}`}>{c.passed ? 'OK' : `${Math.round(c.score * 100)}%`}</span></td><td className="small">{c.evidence}</td></tr>)}
      </tbody></table>
      <p className="small">Funcionamento vale {DEFAULT_POLICY.weights.functionality} dos {DEFAULT_POLICY.weights.functionality + DEFAULT_POLICY.weights.quality + DEFAULT_POLICY.weights.defense} pontos: {Math.round(last.evaluation.functionality * DEFAULT_POLICY.weights.functionality * 100) / 100} obtidos.</p>
      <p className="small muted">Qualidade técnica ({DEFAULT_POLICY.weights.quality}) e defesa com IA ({DEFAULT_POLICY.weights.defense}) ainda não são avaliadas nesta versão, então ainda não há nota final.</p>
    </section>)}
  </main></>);
}
