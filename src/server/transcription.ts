import 'server-only';
import { MongoServerError, ObjectId } from 'mongodb';
import { z } from 'zod';
import { MAX_AUDIO_BYTES } from '@/domain/defense-audio';
import { col, db } from './db';
import { getOwnAttempt, PolicyError } from './learning';
import type { Session } from './session';

export const TRANSCRIPT_RETENTION_DAYS = 7;

const responseSchema = z.object({ text: z.string().trim().min(1).max(20_000) });

/** Dados de retomada; não expõe respostas de outra tentativa. */
export async function defenseProgress(session: Session, attemptId: string) {
  const attempt = await getOwnAttempt(session, attemptId);
  if (!attempt.userId.equals(session.userId)) throw new PolicyError('Só o aluno responde à própria defesa.');
  const d = await db();
  const submission = await col.submissions(d).find({ attemptId: attempt._id }).sort({ createdAt: -1 }).limit(1).next();
  if (!submission?.interviewQuestions) throw new PolicyError('As perguntas ainda não foram geradas.');
  const answers = await col.defenseAnswers(d).find({ attemptId: attempt._id, status: 'complete' }).toArray();
  const completed = new Set([...(attempt.defenseAnsweredIndices ?? []), ...answers.map(x => x.questionIndex)]);
  return { completed: [...completed].sort(), transcripts: answers.map(x => ({ questionIndex: x.questionIndex, transcript: x.transcript ?? '' })) };
}

/** Grava apenas a transcrição por sete dias; a marca de conclusão continua após o TTL. */
export async function transcribeAnswer(session: Session, attemptId: string, questionIndex: 0 | 1, mimeType: 'audio/webm' | 'audio/ogg' | 'audio/mp4', bytes: Uint8Array) {
  if (!bytes.length || bytes.length > MAX_AUDIO_BYTES) throw new PolicyError('Áudio vazio ou grande demais.');
  const attempt = await getOwnAttempt(session, attemptId);
  if (!attempt.userId.equals(session.userId)) throw new PolicyError('Só o aluno responde à própria defesa.');
  const d = await db();
  const submissions = col.submissions(d);
  const submission = await submissions.find({ attemptId: attempt._id }).sort({ createdAt: -1 }).limit(1).next();
  if (!submission?.interviewQuestions?.questions[questionIndex]) throw new PolicyError('As perguntas ainda não foram geradas.');
  if (attempt.defenseAnsweredIndices?.includes(questionIndex)) throw new PolicyError('Esta pergunta já foi respondida.');
  const answers = col.defenseAnswers(d);
  const now = new Date();
  const claim = { _id: new ObjectId(), submissionId: submission._id, attemptId: attempt._id, userId: session.userId, questionIndex,
    status: 'processing' as const, createdAt: now, expiresAt: new Date(now.getTime() + TRANSCRIPT_RETENTION_DAYS * 86_400_000) };
  try {
    await answers.insertOne(claim);
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) throw new PolicyError('Esta pergunta já está sendo processada ou foi respondida.');
    throw error;
  }
  try {
    const key = process.env.OPENAI_API_KEY;
    if (!key) throw new Error('Transcrição não configurada.');
    const form = new FormData();
    form.append('model', process.env.OPENAI_TRANSCRIPTION_MODEL ?? 'gpt-4o-mini-transcribe');
    form.append('language', 'pt');
    form.append('file', new File([Buffer.from(bytes)], `resposta.${mimeType.split('/')[1]}`, { type: mimeType }));
    const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST', headers: { authorization: `Bearer ${key}` }, body: form, signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`Transcrição indisponível (${response.status}).`);
    const result = responseSchema.parse(await response.json());
    await answers.updateOne({ _id: claim._id, status: 'processing' }, { $set: { status: 'complete', transcript: result.text } });
    await col.attempts(d).updateOne({ _id: attempt._id }, { $addToSet: { defenseAnsweredIndices: questionIndex } });
    return result.text;
  } catch (error) {
    await answers.deleteOne({ _id: claim._id, status: 'processing' });
    throw error;
  }
}
