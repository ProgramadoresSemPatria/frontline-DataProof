import { DEFAULT_POLICY } from '@/domain/scoring';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Header } from '@/components/Header';
import { ActionForm } from '@/components/ActionForm';
import { DisqualificationAppealCard } from '@/components/DisqualificationAppealCard';
import { requireUser } from '@/server/session';
import { getOwnAppeal } from '@/server/appeals';
import { NotFoundError, getOwnAttempt } from '@/server/learning';
import { ExamMode } from '@/components/ExamMode';
import { ExamAnswers } from '@/components/ExamAnswers';
import { CheckIn } from '@/components/exam/CheckIn';
import { CHECKIN_KINDS, hasCheckIn } from '@/domain/checkin';
import { EVENT_LABELS, hasConsent, RETENTION_DAYS } from '@/domain/integrity';
import { isOpen } from '@/server/integrity';
import { acceptConsent } from '@/app/consent-actions';
import { ensureAttemptExam, QuestionBankUnavailableError } from '@/server/data-engineer-exam';
import { getAiCorrection } from '@/server/ai-correction';
import { normalizeAiCorrectionStatus } from '@/domain/ai-correction-status';
import { retryAiCorrectionAction } from '@/app/exam-answer-actions';
import { EXAM_QUIT_PATH } from '@/domain/exam-browser';
import { getTrack } from '@/domain/tracks';

export const dynamic = 'force-dynamic';

export default async function Desafio({ params }: PageProps<'/tentativas/[id]/desafio'>) {
  const { id } = await params;
  const session = await requireUser();
  const attempt = await getOwnAttempt(session, id).catch(e => { if (e instanceof NotFoundError) notFound(); throw e; });
  const track = getTrack(attempt.trackId);
  if (!track) notFound();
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
  const [publicExam, aiCorrection] = await Promise.all([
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
        <p>Questões de análise: <b>{aiCorrection.grade.functionalityPoints} de {DEFAULT_POLICY.weights.functionality}</b>.</p>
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
  </>);
  return (<><Header /><main className="challenge-page">
    <div className="challenge-hero">
      <p className="small"><Link href={`/tentativas/${id}`}>← Voltar à trilha</Link></p>
      <h1>Desafio: {track.title}</h1>
      <p className="muted challenge-description">{track.challenge}</p>
    </div>
    <details className="challenge-guidance"><summary>Respostas salvas automaticamente · veja as orientações da prova</summary><p className="small">O envio final encerra a prova. {defense && 'A entrevista com IA abre em seguida. '}A prova tem só questões de análise: escolha uma alternativa e justifique em uma frase. A correção é aplicada após o envio. Uso de IA permitido com declaração (regra proposta).</p></details>
    {!exam ? content
      : !hasConsent(attempt.consent) ? <ConsentCard attemptId={id} includesDefense={defense} />
      : !hasCheckIn(attempt.checkIn) ? <CheckIn attemptId={id} done={CHECKIN_KINDS.filter(kind => attempt.checkIn?.[kind])} />
      : <ExamMode attemptId={id}>{content}</ExamMode>}
  </main></>);
}

/** Termo LGPD (versão em CONSENT_VERSION). Sem aceite, a prova não começa. */
function ConsentCard({ attemptId, includesDefense }: { attemptId: string; includesDefense: boolean }) {
  return (<section className="card" aria-label="Consentimento"><h3>Antes de começar: uso dos seus dados</h3>
    <p className="small muted">A prova mede sinais da câmera e do microfone no navegador e registra eventos de integridade. Leia os detalhes antes de aceitar.</p>
    {includesDefense && <p className="small muted">Na entrevista, a OpenAI recebe trechos das suas justificativas para gerar perguntas e o áudio que você gravar para transcrever as respostas.</p>}
    <details className="challenge-disclosure"><summary>Como seus dados são usados</summary>
    <ul className="small">
      <li><b>Finalidade:</b> garantir a integridade da prova e da certificação.</li>
      <li><b>Correção:</b> quando ativada, o DataProof envia suas respostas e justificativas à OpenAI para avaliar a prova.</li>
      <li><b>Check-in:</b> antes da prova, uma selfie e uma foto do seu documento com foto são guardadas para confirmar sua identidade. Só a equipe de avaliação vê essas fotos.</li>
      <li><b>Câmera e microfone:</b> são medidos só no seu navegador, sem gravação contínua. Uma foto só é guardada quando há alerta.</li>
      {includesDefense && <li><b>Entrevista com IA:</b> até três respostas gravadas, de 75 segundos cada. A OpenAI recebe trechos das suas justificativas para gerar as perguntas, o áudio para transcrever e as transcrições para preparar a última pergunta e avaliar a conversa. O DataProof não guarda o áudio. As transcrições expiram após 7 dias.</li>}
      <li><b>Saída da prova:</b> trocar de aba, perder o foco ou sair da tela cheia desclassifica a tentativa e bloqueia a retomada. Recarregar retoma apenas se a tentativa continuar aberta.</li>
      <li><b>Outros eventos:</b> colar texto, abrir a prova em outra aba, usar um segundo monitor e falar sem parar por 10 s ou mais são registrados e contam para um índice de integridade.</li>
      <li><b>Retenção:</b> {RETENTION_DAYS} dias; depois eventos e fotos (inclusive as do check-in) são apagados automaticamente.</li>
      <li><b>Seus direitos:</b> decisões tomadas com apoio de IA podem ser contestadas e revistas por uma pessoa (LGPD, art. 20).</li>
    </ul>
    </details>
    <ActionForm action={acceptConsent} submit="Aceitar e continuar">
      <input type="hidden" name="attemptId" value={attemptId} />
      <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontWeight: 400 }}><input type="checkbox" name="aceite" required /> Li e aceito o uso dos meus dados para a prova{includesDefense ? ' e a entrevista' : ''}.</label>
    </ActionForm>
  </section>);
}
