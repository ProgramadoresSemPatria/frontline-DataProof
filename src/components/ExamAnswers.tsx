'use client';
import { useActionState, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { CandidateAnswer, PublicExam, PublicQuestion } from '@/domain/contracts';
import type { FormState } from '@/app/action-state';
import { saveCandidateAnswersAction, submitCandidateAnswersAction } from '@/app/exam-answer-actions';
import { ExecutionEditor } from './ExecutionEditor';

type SaveStatus = 'waiting' | 'saving' | 'saved' | 'error';

function initialAnswer(question: PublicQuestion, existing: CandidateAnswer | undefined): CandidateAnswer {
  if (existing?.kind === question.kind && existing.questionId === question.id) return existing;
  return question.kind === 'analysis'
    ? { kind: 'analysis', questionId: question.id, selectedOptionId: null, justification: '' }
    : { kind: 'practice', questionId: question.id, code: '' };
}

export function ExamAnswers({
  attemptId,
  exam,
  initialAnswers,
  canEdit,
  showAnswers,
  defenseHref,
}: {
  attemptId: string;
  exam: PublicExam;
  initialAnswers: CandidateAnswer[];
  canEdit: boolean;
  showAnswers: boolean;
  defenseHref?: string;
}) {
  const router = useRouter();
  const savedById = new Map(initialAnswers.map((answer) => [answer.questionId, answer]));
  const [answers, setAnswers] = useState(() => exam.questions.map((question) => initialAnswer(question, savedById.get(question.id))));
  const latestAnswers = useRef(answers);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const revision = useRef(0);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>(initialAnswers.length ? 'saved' : 'waiting');
  const [submitState, submitAction, submitting] = useActionState(async (previous: FormState, form: FormData) => {
    const result = await submitCandidateAnswersAction(previous, form);
    if (result?.ok) {
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      if (defenseHref) router.replace(defenseHref);
    }
    return result;
  }, undefined);
  const [currentQuestion, setCurrentQuestion] = useState(0);
  const oneAtATime = canEdit;
  const lastQuestion = exam.questions.length - 1;
  const visibleQuestions = oneAtATime ? exam.questions.slice(currentQuestion, currentQuestion + 1) : exam.questions;

  function updateAnswer(answer: CandidateAnswer) {
    const next = latestAnswers.current.map((current) => current.questionId === answer.questionId ? answer : current);
    latestAnswers.current = next;
    setAnswers(next);
    if (!canEdit) return;

    const currentRevision = ++revision.current;
    setSaveStatus('saving');
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const form = new FormData();
      form.set('attemptId', attemptId);
      form.set('candidateAnswers', JSON.stringify(next));
      saveQueue.current = saveQueue.current.catch(() => {}).then(async () => {
        try {
          const result = await saveCandidateAnswersAction(form);
          if (revision.current !== currentRevision) return;
          setSaveStatus(result?.error ? 'error' : 'saved');
        } catch {
          if (revision.current === currentRevision) setSaveStatus('error');
        }
      });
    }, 600);
  }

  if (!showAnswers) {
    return <ol>{exam.questions.map((question) => <QuestionContent key={question.id} question={question} showOptions />)}</ol>;
  }

  return (
    <form
      action={submitAction}
      className={`exam-answer-form${oneAtATime ? ' exam-solo-form' : ''}`}
      onSubmit={(event) => {
        if (oneAtATime && currentQuestion < lastQuestion) {
          event.preventDefault();
          setCurrentQuestion(currentQuestion + 1);
          return;
        }
        if (saveTimer.current) clearTimeout(saveTimer.current);
      }}
    >
      <input type="hidden" name="attemptId" value={attemptId} />
      <input type="hidden" name="candidateAnswers" value={JSON.stringify(answers)} />
      {oneAtATime && <div className="exam-progress">
        <p aria-label="Progresso da prova" aria-live="polite">Questão {currentQuestion + 1} de {exam.questions.length}</p>
        <progress value={currentQuestion + 1} max={exam.questions.length} aria-label="Progresso das questões" />
      </div>}
      <ol start={oneAtATime ? currentQuestion + 1 : 1}>
        {visibleQuestions.map((question) => {
          const answer = answers.find((candidateAnswer) => candidateAnswer.questionId === question.id);
          return (
            <QuestionContent key={question.id} question={question}>
              {question.kind === 'analysis' && answer?.kind === 'analysis' && (
                <fieldset className="answer-options" disabled={!canEdit || submitting}>
                  <legend>Escolha uma alternativa</legend>
                  <label htmlFor={`answer-${question.id}-blank`}>
                    <input
                      id={`answer-${question.id}-blank`}
                      type="radio"
                      name={`answer-${question.id}`}
                      checked={answer.selectedOptionId === null}
                      onChange={() => updateAnswer({ ...answer, selectedOptionId: null })}
                    />
                    Sem resposta
                  </label>
                  {question.options.map((option) => (
                    <label key={option.id} htmlFor={`answer-${question.id}-${option.id}`}>
                      <input
                        id={`answer-${question.id}-${option.id}`}
                        type="radio"
                        name={`answer-${question.id}`}
                        value={option.id}
                        checked={answer.selectedOptionId === option.id}
                        onChange={() => updateAnswer({ ...answer, selectedOptionId: option.id })}
                      />
                      {option.text}
                    </label>
                  ))}
                </fieldset>
              )}
              {question.kind === 'analysis' && answer?.kind === 'analysis' && (
                <label className="answer-field">
                  Justificativa em uma frase (até 500 caracteres)
                  <textarea
                    aria-label={`Justificativa da questão ${question.id}`}
                    value={answer.justification}
                    maxLength={500}
                    readOnly={!canEdit || submitting}
                    onChange={(event) => updateAnswer({ ...answer, justification: event.target.value })}
                  />
                </label>
              )}
              {question.kind === 'practice' && answer?.kind === 'practice' && (
                <div className="answer-field">
                  <span>Resposta em código (até 50.000 caracteres)</span>
                  {(question.language === 'python' || question.language === 'sql' || question.language === 'typescript') ? (
                    <ExecutionEditor
                      questionId={question.id}
                      attemptId={attemptId}
                      language={exam.profile === 'ai-engineer' ? 'ai-python' : question.language}
                      examples={question.visibleExamples}
                      value={answer.code}
                      disabled={!canEdit || submitting}
                      onChange={(code) => updateAnswer({ ...answer, code: code.slice(0, 50_000) })}
                    />
                  ) : <p className="notice small">Este executor ainda não está disponível para a linguagem {question.language}.</p>}
                </div>
              )}
            </QuestionContent>
          );
        })}
      </ol>

      {canEdit && <>
        <p className="small muted" role={saveStatus === 'error' ? 'alert' : 'status'} aria-live="polite">
          {saveStatus === 'saving' && 'Salvando respostas…'}
          {saveStatus === 'saved' && 'Respostas salvas automaticamente.'}
          {saveStatus === 'waiting' && 'As respostas serão salvas automaticamente.'}
          {saveStatus === 'error' && 'Não foi possível salvar. Verifique a conexão; você também pode tentar enviar novamente.'}
        </p>
        {currentQuestion === lastQuestion && <p className="notice small">O envio encerra a tentativa e bloqueia novas alterações. Questões sem resposta serão registradas como omitidas.</p>}
        {currentQuestion === lastQuestion && defenseHref && <p className="small">Após o envio, você seguirá para a entrevista com IA. Ela precisa de código, justificativa escrita ou trechos de um CSV enviado anteriormente. Se enviar só alternativas e não houver CSV, sua prova ficará registrada com a decisão pendente.</p>}
        {submitState?.error && <p className="error" role="alert">{submitState.error}</p>}
        <div className="exam-question-nav">
          {currentQuestion > 0 && <button type="button" className="ghost" onClick={() => setCurrentQuestion(currentQuestion - 1)} disabled={submitting}>Questão anterior</button>}
          {currentQuestion < lastQuestion
            ? <button type="button" onClick={(event) => { event.preventDefault(); setCurrentQuestion(currentQuestion + 1); }} disabled={submitting}>Próxima questão</button>
            : <button type="submit" disabled={submitting} aria-busy={submitting}>{submitting ? 'Enviando…' : 'Enviar prova final'}</button>}
        </div>
      </>}
      {submitState?.ok && <p className="small" role="status">{submitState.ok}</p>}
    </form>
  );
}

function QuestionContent({ question, children, showOptions = false }: { question: PublicQuestion; children?: ReactNode; showOptions?: boolean }) {
  return (
    <li className="question-item">
      <p><b>{question.prompt}</b> <span className="tag">{question.points} {question.points === 1 ? "ponto" : "pontos"}</span></p>
      {question.kind === 'analysis' && showOptions ? (
        <ul>{question.options.map((option) => <li key={option.id}>{option.text}</li>)}</ul>
      ) : question.kind === 'practice' ? (
        <div>
          <p className="small">Linguagem: {question.language}</p>
          {question.visibleExamples.map((example) => <div key={example.id} className="small">
            <b>{example.description}</b><pre>{example.input}</pre><span>Saída esperada: </span><pre>{example.expectedOutput}</pre>
          </div>)}
        </div>
      ) : null}
      {children}
    </li>
  );
}
