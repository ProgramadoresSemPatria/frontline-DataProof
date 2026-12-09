import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Header } from '@/components/Header';
import { DefenseRecorder } from '@/components/DefenseRecorder';
import { getInterviewQuestions } from '@/server/interview';
import { defenseProgress } from '@/server/transcription';
import { NotFoundError, PolicyError } from '@/server/learning';
import { requireUser } from '@/server/session';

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
    return <><Header /><main><p className="small"><Link href={`/tentativas/${id}`}>← Voltar à trilha</Link></p><h1>Defesa técnica</h1><p className="notice" role="status">{message}</p></main></>;
  }
  const progress = await defenseProgress(session, id);
  return <><Header /><main><p className="small"><Link href={`/tentativas/${id}`}>← Voltar à trilha</Link></p><h1>Defesa da sua entrega</h1><DefenseRecorder attemptId={id} questions={questions.questions} initialProgress={progress} /><p className="small"><Link href={`/tentativas/${id}/resultado`}>Ver resultado e revisão humana</Link></p></main></>;
}
