import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Header } from '@/components/Header';
import { ActionForm } from '@/components/ActionForm';
import { DisqualificationAppealCard } from '@/components/DisqualificationAppealCard';
import { requireUser } from '@/server/session';
import { getOwnAppeal } from '@/server/appeals';
import { NotFoundError, getOwnAttempt } from '@/server/learning';
import { MAX_SUBMISSIONS, latestSubmission, submissionCount } from '@/server/challenge';
import { ExamMode } from '@/components/ExamMode';
import { ExamAnswers } from '@/components/ExamAnswers';
import { EVENT_LABELS, hasConsent, RETENTION_DAYS } from '@/domain/integrity';
import { isOpen } from '@/server/integrity';
import { uploadOutputs } from '@/app/submission-actions';
import { acceptConsent } from '@/app/consent-actions';
import { ensureAttemptExam, QuestionBankUnavailableError } from '@/server/data-engineer-exam';
import { getAiCorrection } from '@/server/ai-correction';
import { normalizeAiCorrectionStatus } from '@/domain/ai-correction-status';
import { retryAiCorrectionAction } from '@/app/exam-answer-actions';
import { EXAM_QUIT_PATH } from '@/domain/exam-browser';
import { getTrack } from '@/domain/tracks';

export const dynamic = 'force-dynamic';

const FILES = [
  ['clean', 'Execução 1: clean.csv'], ['dailyRevenue', 'Execução 1: daily_revenue.csv'],
  ['rerun_clean', 'Reexecução: clean.csv'], ['rerun_dailyRevenue', 'Reexecução: daily_revenue.csv'],
] as const;

export default async function Desafio({ params }: PageProps<'/tentativas/[id]/desafio'>) {
  const { id } = await params;
  const session = await requireUser();
  const attempt = await getOwnAttempt(session, id).catch(e => { if (e instanceof NotFoundError) notFound(); throw e; });
  const track = getTrack(attempt.trackId);
  if (!track) notFound();
  const dataEngineer = attempt.trackId === 'data-engineer';
  const defense = track.defense;
  if (attempt.userId.equals(session.userId) && attempt.state === 'disqualified') {
    const appeal = await getOwnAppeal(session, id);
    const reasonLabel = attempt.disqualification ? EVENT_LABELS[attempt.disqualification.reason] : 'Saída da prova';
    return (<><Header /><main className="challenge-page">
      <p className="small"><Link href={`/tentativas/${id}`}>← Voltar à trilha</Link></p>
      <h1>Desafio: {track.title}</h1>
      <section className="card" role="alert"><h2>Tentativa desclassificada</h2>
        <p>A tentativa foi encerrada no servidor por evento de integridade ({reasonLabel}) e as respostas não podem mais ser alteradas ou enviadas.</p>
        <p style={{ marginBottom: 0 }}><a className="btn ghost" href={EXAM_QUIT_PATH}>Encerrar aplicativo de prova</a></p>
      </section>
      <DisqualificationAppealCard attemptId={id} appeal={appeal} canContest />
    </main></>);
  }
  const [last, count, publicExam, aiCorrection] = await Promise.all([
    dataEngineer ? latestSubmission(attempt._id) : null,
    dataEngineer ? submissionCount(attempt._id) : 0,
    ensureAttemptExam(attempt).catch(error => {
      if (error instanceof QuestionBankUnavailableError) return null;
      throw error;
    }),
    getAiCorrection(attempt._id),
  ]);
  if (!publicExam) return <><Header /><main className="challenge-page">
    <p><Link href={`/tentativas/${id}`}>← Voltar à trilha</Link></p>
    <h1>Desafio: {track.title}</h1>
    <p role="status">O banco de questões desta prova ainda está indisponível. Sua tentativa poderá ser retomada quando o banco estiver disponível.</p>
  </main></>;
  const own = attempt.userId.equals(session.userId);
  // Modo prova só para o próprio aluno com a tentativa aberta; o admin vê o conteúdo direto.
  const exam = own && isOpen(attempt);
  const questionSection = (
    <section className="card exam-question-stage" aria-label={`Questões da prova ${track.title}`}>
      <div className="spread"><h2>Questões da prova</h2><span className="muted small">Banco {publicExam.questionBankVersion}</span></div>
      <p className="small muted">Sua variante é fixa nesta tentativa. As respostas corretas e os critérios de avaliação ficam protegidos no servidor.</p>
      <ExamAnswers
        attemptId={id}
        exam={publicExam}
        initialAnswers={own ? attempt.candidateAnswers ?? [] : []}
        canEdit={own && attempt.state === 'in_progress'}
        showAnswers={own}
        defenseHref={defense ? `/tentativas/${id}/defesa` : undefined}
      />
    </section>
  );
  const content = (<>
    {own && attempt.state === 'submitted' && attempt.submittedAt && (
      <div className="spread" style={{ marginTop: 12, alignItems: 'center' }}>
        <p className="challenge-submitted" role="status" style={{ margin: 0 }}>Prova enviada em {attempt.submittedAt.toLocaleString('pt-BR')}.</p>
        <a className="btn ghost" href={EXAM_QUIT_PATH}>Encerrar aplicativo de prova</a>
      </div>
    )}
    {defense && own && attempt.state === 'submitted' && (
      <p><Link className="btn" href={`/tentativas/${id}/defesa`}>Abrir entrevista com IA</Link></p>
    )}
    {own && attempt.state === 'submitted' && <section className="card" aria-label="Correção da prova">
      <h3>Correção da prova</h3>
      {aiCorrection?.status === 'completed' && aiCorrection.grade ? <>
        <p>Análise: <b>{aiCorrection.grade.analysisPoints} de 20</b> · Prática: <b>{aiCorrection.grade.practicePoints} de 30</b> · Qualidade: <b>{aiCorrection.grade.qualityPoints} de 15</b>.</p>
        <p className="small muted">Correção registrada com modelo {aiCorrection.model} e prompt {aiCorrection.promptVersion}.{defense && ' A avaliação da entrevista aparece no resultado.'}</p>
      </> : aiCorrection && normalizeAiCorrectionStatus(aiCorrection.status) === 'infra_failure'
        ? <>
          <p className="small" role="status">A correção por IA não foi concluída por uma falha da plataforma. Suas respostas foram preservadas, sem reprovação e sem gastar outra tentativa.</p>
          <ActionForm action={retryAiCorrectionAction} submit="Reprocessar correção">
            <input type="hidden" name="attemptId" value={id} />
          </ActionForm>
        </>
        : <p className="small" role="status">A correção por IA está pendente. Suas respostas foram preservadas.</p>}
    </section>}
    {own && attempt.state === 'submitted'
      ? <details className="exam-review"><summary>Revisar questões e respostas da prova</summary>{questionSection}</details>
      : questionSection}
    {dataEngineer && <details className="exam-resources" {...(!exam ? { open: true } : {})}>
      <summary>Dados e entregas do desafio</summary>
    <section className="card"><h3>1. Baixe o lote da sua tentativa</h3><p className="small muted">Cada tentativa recebe dados diferentes, com dificuldade equivalente.</p><a className="btn" href={`/tentativas/${id}/desafio/lote`} download>Baixar vendas.csv</a></section>
    {own && attempt.state === 'in_progress' && <section className="card"><h3>2. Envie as saídas</h3><p className="small muted">Envios: {count} de {MAX_SUBMISSIONS}. Cada arquivo até 2 MB.</p>
      <ActionForm action={uploadOutputs} submit="Avaliar saídas">
        <input type="hidden" name="attemptId" value={id} />
        {FILES.map(([name, label]) => <label key={name}>{label}<input type="file" name={name} accept=".csv,text/csv" required /></label>)}
      </ActionForm></section>}
    {last && (<section className="card" aria-label="Avaliação das saídas">
      <div className="spread"><h3>Última avaliação preliminar das saídas</h3><span className="muted small">{last.createdAt.toLocaleString('pt-BR')} · avaliador {last.evaluatorVersion}</span></div>
      <p><b>Funcionamento: {Math.round(last.evaluation.functionality * 100)}%</b></p>
      <table><thead><tr><th>Critério</th><th>Resultado</th><th>Evidência</th></tr></thead><tbody>
        {last.evaluation.criteria.map(c => <tr key={c.id}><td>{c.label}{last.evaluation.critical.some(k => k.id === c.id) && <> <span className="tag warn">crítico</span></>}</td><td><span className={`tag ${c.passed ? 'ok' : 'bad'}`}>{c.passed ? 'OK' : `${Math.round(c.score * 100)}%`}</span></td><td className="small">{c.evidence}</td></tr>)}
      </tbody></table>
      <p className="small muted">Esta avaliação das saídas é evidência técnica preliminar e não compõe a nota da prova. A correção da prática e da qualidade usa a rubrica privada após o envio final.</p>
    </section>)}
    </details>}
  </>);
  return (<><Header /><main className="challenge-page">
    <div className="challenge-hero">
      <p className="small"><Link href={`/tentativas/${id}`}>← Voltar à trilha</Link></p>
      <h1>Desafio: {track.title}</h1>
      <p className="muted challenge-description">{dataEngineer ? <>Limpe o lote, remova duplicatas, calcule a receita diária por loja e prove que reexecutar o mesmo lote não duplica registros. O enunciado completo está em <a href="https://github.com/ProgramadoresSemPatria/frontline-DataProof/blob/main/challenges/data-engineer/README.md" target="_blank" rel="noreferrer">challenges/data-engineer</a>.</> : track.challenge}</p>
    </div>
    <details className="challenge-guidance"><summary>Respostas salvas automaticamente · veja as orientações da prova</summary><p className="small">O envio final encerra a prova. {defense && 'A entrevista com IA abre em seguida. '}{dataEngineer && 'O envio de CSV é opcional e serve para uma avaliação preliminar. '}Os testes visíveis do editor são informativos e não alteram a nota. A correção por IA é aplicada após o envio quando habilitada. Uso de IA permitido com declaração (regra proposta).</p></details>
    {!exam ? content : !hasConsent(attempt.consent) ? <ConsentCard attemptId={id} includesDefense={defense} /> : <ExamMode attemptId={id}>{content}</ExamMode>}
  </main></>);
}

/** Termo LGPD (versão em CONSENT_VERSION). Sem aceite, a prova não começa. */
function ConsentCard({ attemptId, includesDefense }: { attemptId: string; includesDefense: boolean }) {
  return (<section className="card" aria-label="Consentimento"><h3>Antes de começar: uso dos seus dados</h3>
    <p className="small muted">A prova mede sinais da câmera e do microfone no navegador e registra eventos de integridade. Leia os detalhes antes de aceitar.</p>
    {includesDefense && <p className="small muted">Na entrevista, a OpenAI recebe trechos da entrega para gerar perguntas e o áudio que você gravar para transcrever as respostas.</p>}
    <details className="challenge-disclosure"><summary>Como seus dados são usados</summary>
    <ul className="small">
      <li><b>Finalidade:</b> garantir a integridade da prova e da certificação.</li>
      <li><b>Correção:</b> quando ativada, o DataProof envia respostas e código à OpenAI para avaliar a prova.</li>
      <li><b>Câmera e microfone:</b> são medidos só no seu navegador, sem gravação contínua. Uma foto só é guardada quando há alerta.</li>
      {includesDefense && <li><b>Entrevista com IA:</b> até três respostas gravadas, de 75 segundos cada. A OpenAI recebe trechos da entrega para gerar as perguntas, o áudio para transcrever e as transcrições para preparar a última pergunta e avaliar a conversa. O DataProof não guarda o áudio. As transcrições expiram após 7 dias.</li>}
      <li><b>Saída da prova:</b> trocar de aba, perder o foco ou sair da tela cheia desclassifica a tentativa e bloqueia a retomada. Recarregar retoma apenas se a tentativa continuar aberta; o seletor de arquivos é exceção.</li>
      <li><b>Outros eventos:</b> colar texto, abrir a prova em outra aba, usar um segundo monitor e falar sem parar por 10 s ou mais são registrados e contam para um índice de integridade.</li>
      <li><b>Retenção:</b> {RETENTION_DAYS} dias; depois eventos e fotos são apagados automaticamente.</li>
      <li><b>Seus direitos:</b> decisões tomadas com apoio de IA podem ser contestadas e revistas por uma pessoa (LGPD, art. 20).</li>
    </ul>
    </details>
    <ActionForm action={acceptConsent} submit="Aceitar e continuar">
      <input type="hidden" name="attemptId" value={attemptId} />
      <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontWeight: 400 }}><input type="checkbox" name="aceite" required /> Li e aceito o uso dos meus dados para a prova{includesDefense ? ' e a entrevista' : ''}.</label>
    </ActionForm>
  </section>);
}
