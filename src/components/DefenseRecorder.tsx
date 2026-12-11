'use client';

import { useEffect, useRef, useState } from 'react';
import type { FollowupQuestion, InterviewQuestions } from '@/domain/decision';

const LIMIT_SECONDS = 75;
const MAX_AUDIO_BYTES = 5 * 1024 * 1024;

type Phase = 'ready' | 'recording' | 'sending' | 'retry' | 'blocked' | 'preparing' | 'followupRetry' | 'done';
type TranscriptProgress = { questionIndex: number; transcript: string };

async function recoverTranscript(endpoint: string, questionIndex: number) {
  try {
    const response = await fetch(endpoint);
    if (!response.ok) return undefined;
    const { transcripts } = await response.json() as { transcripts: TranscriptProgress[] };
    return transcripts.find(answer => answer.questionIndex === questionIndex)?.transcript;
  } catch {
    return undefined;
  }
}

/** Uma gravação por pergunta. Em falha de rede, recupera a transcrição ou permite reenviar o áudio. */
export function DefenseRecorder({ attemptId, questions, initialProgress }: { attemptId: string; questions: InterviewQuestions['questions']; initialProgress: { completed: number[]; transcripts: TranscriptProgress[]; followupQuestion?: FollowupQuestion | null } }) {
  const nextIndex = [0, 1, 2].find(i => !initialProgress.completed.includes(i)) ?? 3;
  const [index, setIndex] = useState(nextIndex);
  const [phase, setPhase] = useState<Phase>(nextIndex === 3 ? 'done' : nextIndex === 2 && !initialProgress.followupQuestion ? 'preparing' : 'ready');
  const [followup, setFollowup] = useState<FollowupQuestion | null>(initialProgress.followupQuestion ?? null);
  const [remaining, setRemaining] = useState(LIMIT_SECONDS);
  const [error, setError] = useState('');
  const [transcripts, setTranscripts] = useState<string[]>([0, 1, 2].map(i => initialProgress.transcripts.find(x => x.questionIndex === i)?.transcript ?? ''));
  const [evaluation, setEvaluation] = useState<'pending' | 'sending' | 'retry' | 'blocked' | 'complete'>('pending');
  const [evaluationError, setEvaluationError] = useState('');
  const recorder = useRef<MediaRecorder | null>(null);
  const mounted = useRef(false);
  const sendOnStop = useRef(false);
  const stream = useRef<MediaStream | null>(null);
  const clip = useRef<Blob | null>(null);
  const deadline = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const allQuestions = followup ? [...questions, followup] : questions;
  const question = allQuestions[index];

  useEffect(() => {
    if (phase !== 'preparing') return;
    const run = async () => {
      try {
        const response = await fetch(`/tentativas/${attemptId}/defesa/acompanhamento`, { method: 'POST' });
        if (!response.ok) throw new Error('Acompanhamento indisponível');
        const result = await response.json() as FollowupQuestion;
        if (result.questionId !== 'acompanhamento' || !result.text) throw new Error('Pergunta inválida');
        setFollowup(result);
        setPhase('ready');
      } catch { setPhase('followupRetry'); }
    };
    void run();
  }, [attemptId, phase]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      sendOnStop.current = false;
      if (timer.current) clearInterval(timer.current);
      if (recorder.current?.state === 'recording') recorder.current.stop();
      stream.current?.getTracks().forEach(track => track.stop());
    };
  }, []);

  useEffect(() => {
    if (phase !== 'done' || evaluation !== 'pending') return;
    const run = async () => {
      setEvaluation('sending');
      try {
        const response = await fetch(`/tentativas/${attemptId}/defesa/avaliacao`, { method: 'POST' });
        if (!response.ok) {
          const message = await response.text();
          if (response.status === 409 && message.includes('transcrições expiraram')) {
            setEvaluationError(message);
            setEvaluation('blocked');
            return;
          }
          throw new Error('Avaliação indisponível');
        }
        setEvaluation('complete');
      } catch {
        setEvaluation('retry');
      }
    };
    void run();
  }, [attemptId, phase, evaluation]);

  async function send(audio: Blob, questionIndex: number) {
    if (audio.size === 0 || audio.size > MAX_AUDIO_BYTES) {
      setError('O áudio ficou vazio ou passou de 5 MB. A equipe precisa revisar esta tentativa.');
      setPhase('blocked');
      return;
    }
    setPhase('sending');
    setError('');
    const endpoint = `/tentativas/${attemptId}/defesa/transcricao`;
    let transcript: string | undefined;
    try {
      const form = new FormData();
      form.append('questionIndex', String(questionIndex));
      form.append('audio', audio, `resposta-${questionIndex + 1}.${audio.type.includes('ogg') ? 'ogg' : 'webm'}`);
      const response = await fetch(endpoint, { method: 'POST', body: form });
      if (!response.ok) throw new Error('Falha no envio');
      const result: unknown = await response.json();
      const text = (result as { transcript?: unknown }).transcript;
      if (typeof text !== 'string') throw new Error('Transcrição inválida');
      transcript = text;
    } catch {
      transcript = await recoverTranscript(endpoint, questionIndex);
    }
    if (!transcript) {
      setError('Não foi possível enviar o áudio. Você pode reenviar a mesma gravação.');
      setPhase('retry');
      return;
    }
    const savedTranscript = transcript;
    setTranscripts(previous => previous.map((value, i) => i === questionIndex ? savedTranscript : value));
    clip.current = null;
    if (questionIndex === 2) setPhase('done');
    else { setIndex(questionIndex + 1); setRemaining(LIMIT_SECONDS); setPhase(questionIndex === 1 ? 'preparing' : 'ready'); }
  }

  async function start() {
    if (phase !== 'ready') return;
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Este navegador não permite gravar áudio.');
      return;
    }
    try {
      const microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) {
        microphone.getTracks().forEach(track => track.stop());
        return;
      }
      stream.current = microphone;
      const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'].find(type => MediaRecorder.isTypeSupported(type));
      const current = new MediaRecorder(microphone, mimeType ? { mimeType } : undefined);
      const pieces: BlobPart[] = [];
      current.ondataavailable = event => { if (event.data.size) pieces.push(event.data); };
      current.onstop = () => {
        if (timer.current) clearInterval(timer.current);
        microphone.getTracks().forEach(track => track.stop());
        if (!mounted.current || !sendOnStop.current) return;
        sendOnStop.current = false;
        const audio = new Blob(pieces, { type: current.mimeType });
        clip.current = audio;
        void send(audio, index);
      };
      current.onerror = () => {
        sendOnStop.current = false;
        if (timer.current) clearInterval(timer.current);
        microphone.getTracks().forEach(track => track.stop());
        setError('A gravação falhou antes de gerar áudio. Confira o microfone e tente começar de novo.');
        setPhase('ready');
      };
      recorder.current = current;
      current.start();
      deadline.current = Date.now() + LIMIT_SECONDS * 1000;
      setRemaining(LIMIT_SECONDS);
      setPhase('recording');
      timer.current = setInterval(() => {
        const left = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000));
        setRemaining(left);
        if (left === 0 && current.state === 'recording') {
          sendOnStop.current = true;
          current.stop();
        }
      }, 250);
    } catch {
      stream.current?.getTracks().forEach(track => track.stop());
      setError('Não foi possível usar o microfone. Autorize o acesso e tente de novo.');
    }
  }

  const conversation = <ol aria-label="Conversa da defesa" className="defense-chat">{allQuestions.slice(0, Math.min(index + 1, 3)).map((item, i) => <li key={item.questionId}>
    <p className="defense-chat-model"><b>Entrevistador:</b> {item.text}</p>
    {transcripts[i] && <p className="defense-chat-student"><b>Você:</b> {transcripts[i]}</p>}
    {!transcripts[i] && initialProgress.completed.includes(i) && <p className="defense-chat-student"><b>Você:</b> Transcrição removida após o prazo de retenção.</p>}
  </li>)}</ol>;

  if (phase === 'done') return <section className="defense-panel defense-finished" aria-label="Defesa concluída"><div className="defense-panel-heading"><span className="defense-step">Conversa completa</span><h2>Defesa concluída</h2><p>As três respostas foram enviadas para avaliação.</p></div>
    {evaluation === 'sending' && <p role="status">Avaliando a defesa…</p>}
    {evaluation === 'retry' && <><p role="alert">A avaliação está temporariamente indisponível. Suas respostas foram guardadas.</p><button onClick={() => setEvaluation('pending')}>Tentar avaliação novamente</button></>}
    {evaluation === 'blocked' && <p role="alert">{evaluationError}</p>}
    {evaluation === 'complete' && <p role="status">Avaliação registrada.</p>}
    {conversation}</section>;

  return <section className="defense-panel" aria-label="Defesa em áudio">
    <div className="defense-panel-heading"><span className="defense-step">Pergunta {index + 1} de 3</span><h2>Defesa técnica</h2><p>Você tem {LIMIT_SECONDS} segundos por resposta. A gravação termina sozinha, sem pausa ou regravação após o envio. Se você sair antes do fim, o áudio parcial é descartado e poderá começar de novo.</p></div>
    {conversation}
    {question && <p className="defense-quote">{index === 2 ? 'Trecho da sua fala' : 'Trecho da sua entrega'}: <q>{question.quote}</q></p>}
    <div className={`defense-controls${phase === 'recording' ? ' is-recording' : ''}`}><p role="timer" aria-live="off"><b>Tempo restante: {remaining} s</b></p>
    {phase === 'ready' && <button onClick={() => void start()}>Começar resposta {index + 1}</button>}
    {phase === 'recording' && <p role="status">Gravando. O envio começa automaticamente ao fim do tempo.</p>}
    {phase === 'sending' && <p role="status">Enviando e transcrevendo áudio…</p>}
    {phase === 'preparing' && <p role="status">Preparando pergunta de acompanhamento…</p>}
    {phase === 'followupRetry' && <><p role="alert">Não foi possível preparar a pergunta de acompanhamento. Suas respostas continuam salvas.</p><button onClick={() => setPhase('preparing')}>Tentar pergunta novamente</button></>}
    {phase === 'retry' && <button onClick={() => { if (clip.current) void send(clip.current, index); }}>Reenviar a mesma gravação</button>}
    {error && <p className="error" role="alert">{error}</p>}</div>
  </section>;
}
