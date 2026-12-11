import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Header } from '@/components/Header';
import { ActionForm } from '@/components/ActionForm';
import { DEFAULT_POLICY } from '@/domain/scoring';
import { requireUser } from '@/server/session';
import { NotFoundError, getOwnAttempt } from '@/server/learning';
import { MAX_SUBMISSIONS, latestSubmission, submissionCount } from '@/server/challenge';
import { ExamMode } from '@/components/ExamMode';
import { ExamAnswers } from '@/components/ExamAnswers';
import { hasConsent, RETENTION_DAYS } from '@/domain/integrity';
import { isOpen } from '@/server/integrity';
import { uploadOutputs } from '@/app/submission-actions';
import { acceptConsent } from '@/app/consent-actions';
import { ensureDataEngineerExam } from '@/server/data-engineer-exam';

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
  const [last, count, publicExam] = await Promise.all([
    latestSubmission(attempt._id),
    submissionCount(attempt._id),
    ensureDataEngineerExam(attempt),
  ]);
  const own = attempt.userId.equals(session.userId);
  // Modo prova só para o próprio aluno com a tentativa aberta; o admin vê o conteúdo direto.
  const exam = own && isOpen(attempt);
  const content = (<>
    <section className="card" aria-label="Questões da prova Data Engineer">
      <div className="spread"><h2>Questões da prova</h2><span className="muted small">Banco {publicExam.questionBankVersion}</span></div>
      <p className="small muted">Sua variante é fixa nesta tentativa. As respostas corretas e os critérios de avaliação ficam protegidos no servidor.</p>
      <ExamAnswers
        attemptId={id}
        exam={publicExam}
        initialAnswers={own ? attempt.candidateAnswers ?? [] : []}
        canEdit={own && attempt.state === 'in_progress'}
        showAnswers={own}
      />
      {own && attempt.state === 'submitted' && attempt.submittedAt && (
        <p className="small" role="status">Prova enviada em {attempt.submittedAt.toLocaleString('pt-BR')}.</p>
      )}
    </section>
    <section className="card"><h3>1. Baixe o lote da sua tentativa</h3><p className="small muted">Cada tentativa recebe dados diferentes, com dificuldade equivalente.</p><a className="btn" href={`/tentativas/${id}/desafio/lote`} download>Baixar vendas.csv</a></section>
    {own && attempt.state === 'in_progress' && <section className="card"><h3>2. Envie as saídas</h3><p className="small muted">Envios: {count} de {MAX_SUBMISSIONS}. Cada arquivo até 2 MB.</p>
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
      <p className="small muted">Qualidade técnica ({DEFAULT_POLICY.weights.quality}) e a nota da defesa ({DEFAULT_POLICY.weights.defense}) ainda não compõem a nota final nesta versão.</p>
      {own && <Link className="btn" href={`/tentativas/${id}/defesa`}>Iniciar defesa em áudio</Link>}
    </section>)}
  </>);
  return (<><Header /><main>
    <p className="small"><Link href={`/tentativas/${id}`}>← Voltar à trilha</Link></p>
    <h1>Desafio: pipeline de vendas</h1>
    <p className="muted">Limpe o lote, remova duplicatas, calcule a receita diária por loja e prove que reexecutar o mesmo lote não duplica registros. O enunciado completo está em <a href="https://github.com/ProgramadoresSemPatria/frontline-DataProof/blob/main/challenges/data-engineer/README.md" target="_blank" rel="noreferrer">challenges/data-engineer</a>.</p>
    <p className="notice small">As respostas das questões são salvas automaticamente. Envie as saídas CSV antes do envio final das questões, que encerra a tentativa e bloqueia novos arquivos. O editor executa Python/pandas e SQL/SQLite no navegador; os testes visíveis são informativos e não alteram a nota. A defesa em áudio fica disponível após o envio das saídas. A revisão técnica ainda depende de implementação. Uso de IA permitido com declaração (regra proposta).</p>
    {!exam ? content : !hasConsent(attempt.consent) ? <ConsentCard attemptId={id} /> : <ExamMode attemptId={id}>{content}</ExamMode>}
  </main></>);
}

/** Termo LGPD (versão em CONSENT_VERSION). Sem aceite, a prova não começa. */
function ConsentCard({ attemptId }: { attemptId: string }) {
  return (<section className="card" aria-label="Consentimento"><h3>Antes de começar: uso dos seus dados</h3>
    <ul className="small">
      <li><b>Finalidade:</b> garantir a integridade da prova e da certificação.</li>
      <li><b>Durante a prova:</b> a câmera conta rostos e o microfone mede o volume no navegador, sem gravar áudio continuamente. Uma foto só é guardada quando há alerta.</li>
      <li><b>Defesa técnica:</b> suas duas respostas iniciais e uma pergunta de acompanhamento serão gravadas em áudio por até 75 segundos cada e enviadas à OpenAI para transcrição. As duas primeiras transcrições também são enviadas ao modelo para criar a pergunta de acompanhamento. O áudio não é guardado no nosso banco; a transcrição é usada pela IA para avaliar suas respostas e é apagada automaticamente após 7 dias. A avaliação pode permanecer registrada com a entrega.</li>
      <li><b>Eventos:</b> sair da tela cheia, trocar de aba, perder o foco, colar texto, abrir a prova em outra aba, usar um segundo monitor e falar sem parar por 10 s ou mais são registrados e contam para um índice de integridade.</li>
      <li><b>Retenção:</b> {RETENTION_DAYS} dias; depois eventos e fotos são apagados automaticamente.</li>
      <li><b>Seus direitos:</b> decisões tomadas com apoio de IA podem ser contestadas e revistas por uma pessoa (LGPD, art. 20).</li>
    </ul>
    <ActionForm action={acceptConsent} submit="Aceitar e continuar">
      <input type="hidden" name="attemptId" value={attemptId} />
      <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontWeight: 400 }}><input type="checkbox" name="aceite" required /> Li e aceito o uso dos meus dados para a prova e a defesa técnica.</label>
    </ActionForm>
  </section>);
}
