'use client';

import { useEffect, useRef, useState } from 'react';
import type { InterviewQuestions } from '@/domain/decision';

const LIMIT_SECONDS = 75;
const MAX_AUDIO_BYTES = 5 * 1024 * 1024;

type Phase = 'ready' | 'recording' | 'sending' | 'retry' | 'blocked' | 'done';

/** Uma gravação por pergunta. Em falha de rede, reenvia o mesmo áudio. */
export function DefenseRecorder({ attemptId, questions, initialProgress }: { attemptId: string; questions: InterviewQuestions['questions']; initialProgress: { completed: number[]; transcripts: { questionIndex: number; transcript: string }[] } }) {
  const nextIndex = questions.findIndex((_, i) => !initialProgress.completed.includes(i));
  const [index, setIndex] = useState(Math.max(0, nextIndex));
  const [phase, setPhase] = useState<Phase>(nextIndex < 0 ? 'done' : 'ready');
  const [remaining, setRemaining] = useState(LIMIT_SECONDS);
  const [error, setError] = useState('');
  const [transcripts, setTranscripts] = useState<string[]>(questions.map((_, i) => initialProgress.transcripts.find(x => x.questionIndex === i)?.transcript ?? ''));
  const [evaluation, setEvaluation] = useState<'pending' | 'sending' | 'retry' | 'blocked' | 'complete'>('pending');
  const [evaluationError, setEvaluationError] = useState('');
  const recorder = useRef<MediaRecorder | null>(null);
  const mounted = useRef(false);
  const sendOnStop = useRef(false);
  const stream = useRef<MediaStream | null>(null);
  const clip = useRef<Blob | null>(null);
  const deadline = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const question = questions[index];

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
    try {
      const form = new FormData();
      form.append('questionIndex', String(questionIndex));
      form.append('audio', audio, `resposta-${questionIndex + 1}.${audio.type.includes('ogg') ? 'ogg' : 'webm'}`);
      const response = await fetch(`/tentativas/${attemptId}/defesa/transcricao`, { method: 'POST', body: form });
      if (!response.ok) throw new Error('Falha no envio');
      const result: unknown = await response.json();
      const transcript = (result as { transcript?: unknown }).transcript;
      if (typeof transcript !== 'string') throw new Error('Transcrição inválida');
      setTranscripts(previous => previous.map((value, i) => i === questionIndex ? transcript : value));
      clip.current = null;
      if (questionIndex + 1 === questions.length) setPhase('done');
      else { setIndex(questionIndex + 1); setRemaining(LIMIT_SECONDS); setPhase('ready'); }
    } catch {
      setError('Não foi possível enviar o áudio. Você pode reenviar a mesma gravação.');
      setPhase('retry');
    }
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

  if (phase === 'done') return <section className="card" aria-label="Defesa concluída"><h2>Defesa concluída</h2><p>As duas respostas foram enviadas para avaliação.</p>
    {evaluation === 'sending' && <p role="status">Avaliando a defesa…</p>}
    {evaluation === 'retry' && <><p role="alert">A avaliação está temporariamente indisponível. Suas respostas foram guardadas.</p><button onClick={() => setEvaluation('pending')}>Tentar avaliação novamente</button></>}
    {evaluation === 'blocked' && <p role="alert">{evaluationError}</p>}
    {evaluation === 'complete' && <p role="status">Avaliação registrada.</p>}
    <ol>{transcripts.map((text, i) => <li key={i}><b>Resposta {i + 1}:</b> {text || 'Transcrição removida após o prazo de retenção.'}</li>)}</ol></section>;

  return <section className="card" aria-label="Defesa em áudio">
    <div className="spread"><h2>Defesa técnica</h2><span className="tag">Pergunta {index + 1} de {questions.length}</span></div>
    <p className="small muted">Você tem {LIMIT_SECONDS} segundos por resposta. A gravação termina sozinha, sem pausa ou regravação após o envio. Se você sair antes do fim, o áudio parcial é descartado e poderá começar de novo.</p>
    <blockquote>{question.text}</blockquote>
    <p className="small muted">Trecho da sua entrega: <q>{question.quote}</q></p>
    <p role="timer" aria-live="off"><b>Tempo restante: {remaining} s</b></p>
    {phase === 'ready' && <button onClick={() => void start()}>Começar resposta {index + 1}</button>}
    {phase === 'recording' && <p role="status">Gravando. O envio começa automaticamente ao fim do tempo.</p>}
    {phase === 'sending' && <p role="status">Enviando e transcrevendo áudio…</p>}
    {phase === 'retry' && <button onClick={() => { if (clip.current) void send(clip.current, index); }}>Reenviar a mesma gravação</button>}
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}
