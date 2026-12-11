import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Header } from '@/components/Header';
import { DefenseRecorder } from '@/components/DefenseRecorder';
import { getInterviewQuestions } from '@/server/interview';
import { defenseProgress } from '@/server/transcription';
import { NotFoundError, PolicyError } from '@/server/learning';
import { requireUser } from '@/server/session';
import './defesa.css';

export const dynamic = 'force-dynamic';

export default async function Defesa({ params }: PageProps<'/tentativas/[id]/defesa'>) {
  const { id } = await params;
  const session = await requireUser();
  let questions;
  try {
    questions = await getInterviewQuestions(session, id);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    const message = error instanceof PolicyError ? error.message : 'A entrevista está indisponível. Tente novamente mais tarde.';
    return <><Header /><main className="defense-page"><div className="defense-shell"><Link className="defense-back" href={`/tentativas/${id}`}>← Voltar à trilha</Link><header className="defense-intro"><p className="defense-kicker">Entrevista após a prova</p><h1>Defesa técnica</h1><p>Converse sobre as decisões da sua entrega.</p></header><p className="defense-alert" role="status">{message}</p></div></main></>;
  }
  const progress = await defenseProgress(session, id);
  return <><Header /><main className="defense-page"><div className="defense-shell"><Link className="defense-back" href={`/tentativas/${id}`}>← Voltar à trilha</Link><header className="defense-intro"><p className="defense-kicker">Entrevista após a prova</p><h1>Defesa da sua entrega</h1><p>Explique suas escolhas em voz alta. Suas respostas aparecem aqui depois da transcrição.</p></header><DefenseRecorder attemptId={id} questions={questions.questions} initialProgress={progress} /><Link className="defense-result" href={`/tentativas/${id}/resultado`}>Ver resultado e revisão humana <span aria-hidden="true">↗</span></Link></div></main></>;
}
