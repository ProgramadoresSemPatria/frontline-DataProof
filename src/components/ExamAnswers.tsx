'use client';
import { useActionState, useEffect, useRef, useState, type ReactNode } from 'react';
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

function submittedAction(previous: FormState, form: FormData): Promise<FormState> {
  return submitCandidateAnswersAction(previous, form).then(async (result) => {
    if (result?.ok && document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    return result;
  });
}

export function ExamAnswers({
  attemptId,
  exam,
  initialAnswers,
  canEdit,
  showAnswers,
}: {
  attemptId: string;
  exam: PublicExam;
  initialAnswers: CandidateAnswer[];
  canEdit: boolean;
  showAnswers: boolean;
}) {
  const savedById = new Map(initialAnswers.map((answer) => [answer.questionId, answer]));
  const [answers, setAnswers] = useState(() => exam.questions.map((question) => initialAnswer(question, savedById.get(question.id))));
  const latestAnswers = useRef(answers);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const revision = useRef(0);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>(initialAnswers.length ? 'saved' : 'waiting');
  const [submitState, submitAction, submitting] = useActionState(submittedAction, undefined);
  const [activeQuestion, setActiveQuestion] = useState(0);
  const questionFocus = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (canEdit) questionFocus.current?.scrollIntoView({ block: 'start' });
  }, [canEdit]);

  function goToQuestion(index: number) {
    if (index < 0 || index >= exam.questions.length) return;
    setActiveQuestion(index);
    requestAnimationFrame(() => {
      questionFocus.current?.focus({ preventScroll: true });
      questionFocus.current?.scrollIntoView({ block: 'start' });
    });
  }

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
      className="exam-answer-form"
      onSubmit={() => { if (saveTimer.current) clearTimeout(saveTimer.current); }}
    >
      <input type="hidden" name="attemptId" value={attemptId} />
      <input type="hidden" name="candidateAnswers" value={JSON.stringify(answers)} />
      {canEdit && <p ref={questionFocus} tabIndex={-1} className="small muted" aria-live="polite">Questão {activeQuestion + 1} de {exam.questions.length}</p>}
      <ol start={canEdit ? activeQuestion + 1 : undefined}>
        {(canEdit ? exam.questions.slice(activeQuestion, activeQuestion + 1) : exam.questions).map((question) => {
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
                  {(question.language === 'python' || question.language === 'sql') ? (
                    <ExecutionEditor
                      questionId={question.id}
                      attemptId={attemptId}
                      language={question.language}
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

      {canEdit && <div className="row" role="group" aria-label="Navegação entre questões">
        <button type="button" className="ghost" disabled={activeQuestion === 0 || submitting} onClick={() => goToQuestion(activeQuestion - 1)}>Questão anterior</button>
        {activeQuestion < exam.questions.length - 1 && <button type="button" disabled={submitting} onClick={() => goToQuestion(activeQuestion + 1)}>Próxima questão</button>}
      </div>}

      {canEdit && <>
        <p className="small muted" role={saveStatus === 'error' ? 'alert' : 'status'} aria-live="polite">
          {saveStatus === 'saving' && 'Salvando respostas…'}
          {saveStatus === 'saved' && 'Respostas salvas automaticamente.'}
          {saveStatus === 'waiting' && 'As respostas serão salvas automaticamente.'}
          {saveStatus === 'error' && 'Não foi possível salvar. Verifique a conexão; você também pode tentar enviar novamente.'}
        </p>
        <p className="notice small">O envio encerra a tentativa e bloqueia novas alterações. Questões sem resposta serão registradas como omitidas.</p>
        {submitState?.error && <p className="error" role="alert">{submitState.error}</p>}
        {activeQuestion === exam.questions.length - 1 && <button type="submit" disabled={submitting}>{submitting ? 'Enviando…' : 'Enviar prova final'}</button>}
      </>}
      {submitState?.ok && <p className="small" role="status">{submitState.ok}</p>}
    </form>
  );
}

function QuestionContent({ question, children, showOptions = false }: { question: PublicQuestion; children?: ReactNode; showOptions?: boolean }) {
  return (
    <li className="question-item">
      <p><b>{question.prompt}</b> <span className="tag">{question.points} pontos</span></p>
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
