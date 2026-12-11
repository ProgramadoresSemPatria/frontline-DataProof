import 'server-only';
import { MongoServerError, ObjectId } from 'mongodb';
import { z } from 'zod';
import { MAX_AUDIO_BYTES } from '@/domain/defense-audio';
import { hasRecognizableSpeech } from '@/domain/defense-evaluation';
import { hasConsent } from '@/domain/integrity';
import { col, db } from './db';
import { getOwnAttempt, PolicyError } from './learning';
import type { Session } from './session';
import { audioDurationSeconds, MAX_ANSWER_SECONDS } from './audio-duration';
import { currentFollowup } from './followup';

export const TRANSCRIPT_RETENTION_DAYS = 7;
export const TRANSCRIPTION_PROCESSING_LEASE_MS = 120_000;

const responseSchema = z.object({ text: z.string().trim().min(1).max(20_000) });

/** Dados de retomada; não expõe respostas de outra tentativa. */
export async function defenseProgress(session: Session, attemptId: string) {
  const attempt = await getOwnAttempt(session, attemptId);
  if (!attempt.userId.equals(session.userId)) throw new PolicyError('Só o aluno responde à própria defesa.');
  if (!hasConsent(attempt.consent)) throw new PolicyError('Aceite o termo atualizado antes da defesa.');
  const d = await db();
  const submission = await col.submissions(d).find({ attemptId: attempt._id }).sort({ createdAt: -1 }).limit(1).next();
  if (!submission?.interviewQuestions) throw new PolicyError('As perguntas ainda não foram geradas.');
  const answers = await col.defenseAnswers(d).find({ attemptId: attempt._id, status: 'complete', expiresAt: { $gt: new Date() },
    ...(attempt.defenseReopenedAt ? { createdAt: { $gte: attempt.defenseReopenedAt } } : {}) }).toArray();
  if (answers.some(answer => !attempt.defenseAnsweredIndices?.includes(answer.questionIndex))) {
    await col.attempts(d).updateOne({ _id: attempt._id }, { $addToSet: { defenseAnsweredIndices: { $each: answers.map(answer => answer.questionIndex) } } });
  }
  const completed = new Set([...(attempt.defenseAnsweredIndices ?? []), ...answers.map(x => x.questionIndex)]);
  return { completed: [...completed].sort(), transcripts: answers.map(x => ({ questionIndex: x.questionIndex, transcript: x.transcript ?? '' })), followupQuestion: currentFollowup(submission, attempt) };
}

/** Grava apenas a transcrição por sete dias; a marca de conclusão continua após o TTL. */
export async function transcribeAnswer(session: Session, attemptId: string, questionIndex: 0 | 1 | 2, mimeType: 'audio/webm' | 'audio/ogg' | 'audio/mp4', bytes: Uint8Array) {
  if (!bytes.length || bytes.length > MAX_AUDIO_BYTES) throw new PolicyError('Áudio vazio ou grande demais.');
  const attempt = await getOwnAttempt(session, attemptId);
  if (!attempt.userId.equals(session.userId)) throw new PolicyError('Só o aluno responde à própria defesa.');
  if (!hasConsent(attempt.consent)) throw new PolicyError('Aceite o termo atualizado antes da defesa.');
  const d = await db();
  const submissions = col.submissions(d);
  const submission = await submissions.find({ attemptId: attempt._id }).sort({ createdAt: -1 }).limit(1).next();
  if (!submission?.interviewQuestions || (questionIndex < 2 ? !submission.interviewQuestions.questions[questionIndex]
    : !currentFollowup(submission, attempt) || ![0, 1].every(index => attempt.defenseAnsweredIndices?.includes(index)))) {
    throw new PolicyError('A pergunta ainda não foi gerada ou as respostas anteriores faltam.');
  }
  if (attempt.defenseAnsweredIndices?.includes(questionIndex)) throw new PolicyError('Esta pergunta já foi respondida.');
  const answers = col.defenseAnswers(d);
  const saved = await answers.findOne({ attemptId: attempt._id, questionIndex, status: 'complete', expiresAt: { $gt: new Date() },
    ...(attempt.defenseReopenedAt ? { createdAt: { $gte: attempt.defenseReopenedAt } } : {}) });
  if (saved?.transcript) {
    await col.attempts(d).updateOne({ _id: attempt._id }, { $addToSet: { defenseAnsweredIndices: questionIndex } });
    return saved.transcript;
  }
  const duration = await audioDurationSeconds(bytes);
  if (duration > MAX_ANSWER_SECONDS + 1) throw new PolicyError('A resposta ultrapassou 75 segundos. Solicite revisão humana.');
  const now = new Date();
  const claim = { _id: new ObjectId(), submissionId: submission._id, attemptId: attempt._id, userId: session.userId, questionIndex,
    status: 'processing' as const, createdAt: now, expiresAt: new Date(now.getTime() + TRANSCRIPT_RETENTION_DAYS * 86_400_000) };
  try {
    const prior = attempt.defenseReopenedAt && await answers.findOne({ attemptId: attempt._id, questionIndex, createdAt: { $lt: attempt.defenseReopenedAt } });
    if (prior) {
      const replacement = await answers.updateOne({ _id: prior._id, createdAt: prior.createdAt }, {
        $set: { submissionId: claim.submissionId, userId: claim.userId, status: 'processing', createdAt: now, expiresAt: claim.expiresAt },
        $unset: { transcript: '' },
      });
      if (!replacement.matchedCount) throw new PolicyError('Esta pergunta já está sendo processada ou foi respondida.');
      claim._id = prior._id;
    } else await answers.insertOne(claim);
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) {
      // Uma função interrompida não pode prender a resposta até o TTL de sete dias.
      // A troca condicional dá a posse a apenas uma nova chamada; a antiga perde a posse.
      let recoveredClaim = false;
      const stale = await answers.findOne({ attemptId: attempt._id, questionIndex, status: 'processing',
        createdAt: { $lte: new Date(now.getTime() - TRANSCRIPTION_PROCESSING_LEASE_MS) } });
      if (stale) {
        const recovered = await answers.updateOne({ _id: stale._id, status: 'processing', createdAt: stale.createdAt }, {
          $set: { submissionId: claim.submissionId, userId: claim.userId, createdAt: now, expiresAt: claim.expiresAt },
          $unset: { transcript: '' },
        });
        if (recovered.matchedCount) {
          claim._id = stale._id;
          recoveredClaim = true;
        }
      }
      if (!recoveredClaim) {
        const completed = await answers.findOne({ attemptId: attempt._id, questionIndex, status: 'complete', expiresAt: { $gt: new Date() },
          ...(attempt.defenseReopenedAt ? { createdAt: { $gte: attempt.defenseReopenedAt } } : {}) });
        if (completed?.transcript) {
          await col.attempts(d).updateOne({ _id: attempt._id }, { $addToSet: { defenseAnsweredIndices: questionIndex } });
          return completed.transcript;
        }
        throw new PolicyError('Esta pergunta já está sendo processada ou foi respondida.');
      }
    } else throw error;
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
    if (!hasRecognizableSpeech(result.text)) throw new PolicyError('Nenhuma fala foi reconhecida. Grave a resposta novamente.');
    const completed = await answers.updateOne({ _id: claim._id, status: 'processing', createdAt: now },
      { $set: { status: 'complete', transcript: result.text } });
    if (!completed.matchedCount) throw new PolicyError('O processamento da resposta expirou. Envie o áudio novamente.');
    await col.attempts(d).updateOne({ _id: attempt._id }, { $addToSet: { defenseAnsweredIndices: questionIndex } });
    return result.text;
  } catch (error) {
    await answers.deleteOne({ _id: claim._id, status: 'processing', createdAt: now });
    throw error;
  }
}
