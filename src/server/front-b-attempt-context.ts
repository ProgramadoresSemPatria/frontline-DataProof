import 'server-only';
import { validateCandidateAnswers } from '@/domain/candidate-answers';
import { FrontBAttemptContextSchema, FrontBExecutionSchema, type FrontBExecution, type FrontBCorrection, type FrontBInterviewSource } from '@/domain/front-b-attempt-contract';
import { toPublicExam, type GeneratedExam } from '@/domain/question-generator';
import { normalizeAiCorrectionStatus } from '@/domain/ai-correction-status';
import { col, db } from './db';
import { getOwnAttempt, PolicyError } from './learning';
import type { Session } from './session';

function parseExecutionEvidence(evidence: string | undefined, at: Date): FrontBExecution | null {
  if (!evidence) return null;
  try {
    const report: unknown = JSON.parse(evidence);
    if (!report || typeof report !== 'object') return null;
    const value = report as Record<string, unknown>;
    if (typeof value.language !== 'string' || typeof value.status !== 'string'
      || typeof value.passed !== 'number' || typeof value.total !== 'number') return null;
    const parsed = FrontBExecutionSchema.safeParse({
      at: at.toISOString(),
      language: value.language as FrontBExecution['language'],
      status: value.status as FrontBExecution['status'],
      passed: value.passed,
      total: value.total,
      trust: 'client_reported',
    });
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function buildInterviewSource(exam: GeneratedExam, answers: ReturnType<typeof validateCandidateAnswers>, correction: FrontBCorrection): FrontBInterviewSource {
  const extension = { python: 'py', sql: 'sql', typescript: 'ts' } as const;
  const excerpts = answers.flatMap((answer) => {
    if (answer.kind === 'practice') {
      const question = exam.questions.find((item) => item.id === answer.questionId);
      if (question?.kind !== 'practice' || !answer.code.trim()) return [];
      return [{ file: `${question.id}.${extension[question.language]}`, text: answer.code }];
    }
    const text = [answer.selectedOptionId, answer.justification].filter(Boolean).join('\n');
    return text.trim() ? [{ file: `${answer.questionId}.txt`, text }] : [];
  });

  if (correction.status !== 'completed') return { excerpts, criteria: [] };
  const grade = correction.grade;
  const criteria = [
    ...grade.practice.flatMap((item) => item.criteria.map((criterion) => ({
      id: `${item.questionId}:${criterion.id}`,
      label: criterion.id,
      evidence: criterion.evidence,
    }))),
    ...grade.quality.criteria.map((criterion) => ({ id: `quality:${criterion.id}`, label: criterion.id, evidence: criterion.evidence })),
    ...grade.analysis.map((item) => ({ id: `analysis:${item.questionId}`, label: 'Justificativa de análise', evidence: item.evidence || item.justification })),
  ];
  return { excerpts, criteria };
}

/**
 * Contrato interno da Frente A para a Frente B. Exige a sessão do candidato,
 * lê dados persistidos no servidor e remove gabarito/rubricas antes de expor questões.
 */
export async function getFrontBAttemptContext(session: Session, attemptId: string) {
  const attempt = await getOwnAttempt(session, attemptId);
  if (!attempt.userId.equals(session.userId)) throw new PolicyError('A tentativa não pertence a este candidato.');
  if (attempt.state !== 'submitted' || !attempt.submittedAt) {
    throw new PolicyError('A Frente B só pode consultar uma tentativa enviada.');
  }
  if (!attempt.privateExam || !attempt.candidateAnswers) {
    throw new PolicyError('A tentativa enviada não tem prova ou respostas persistidas.');
  }

  const answers = validateCandidateAnswers(attempt.privateExam, attempt.candidateAnswers);
  const database = await db();
  const [events, storedCorrection] = await Promise.all([
    col.integrityEvents(database).find({ attemptId: attempt._id, type: 'execucao_codigo' }).sort({ at: 1 }).toArray(),
    col.aiCorrections(database).findOne({ _id: attempt._id, userId: attempt.userId }),
  ]);

  const executions = events.flatMap((event) => {
    const execution = parseExecutionEvidence(event.evidence, event.at);
    return execution ? [execution] : [];
  });

  let correction: FrontBCorrection;
  if (!storedCorrection) correction = { status: 'not_requested' };
  else if (storedCorrection.status === 'completed' && storedCorrection.grade) {
    correction = { status: 'completed', grade: storedCorrection.grade };
  } else if (normalizeAiCorrectionStatus(storedCorrection.status) === 'queued') correction = { status: 'pending' };
  else correction = { status: 'error' };

  const interviewSource = buildInterviewSource(attempt.privateExam, answers, correction);

  return FrontBAttemptContextSchema.parse({
    contractVersion: 'front-b-attempt-v1',
    attempt: {
      id: attempt._id.toHexString(),
      trackId: attempt.trackId,
      trackVersion: attempt.trackVersion,
      submittedAt: attempt.submittedAt.toISOString(),
    },
    exam: toPublicExam(attempt.privateExam),
    answers,
    executions,
    correction,
    interviewSource,
  });
}
