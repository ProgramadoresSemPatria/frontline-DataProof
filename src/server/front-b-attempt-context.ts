import 'server-only';
import { validateCandidateAnswers } from '@/domain/candidate-answers';
import { FRONT_B_ATTEMPT_CONTRACT_VERSION, FrontBAttemptContextSchema, type FrontBCorrection, type FrontBInterviewSource } from '@/domain/front-b-attempt-contract';
import { toPublicExam } from '@/domain/question-generator';
import { normalizeAiCorrectionStatus } from '@/domain/ai-correction-status';
import { col, db } from './db';
import { getOwnAttempt, PolicyError } from './learning';
import type { Session } from './session';

/** A entrevista usa a alternativa escolhida e a justificativa escrita de cada questão de análise. */
function buildInterviewSource(answers: ReturnType<typeof validateCandidateAnswers>, correction: FrontBCorrection): FrontBInterviewSource {
  const excerpts = answers.flatMap((answer) => {
    const text = [answer.selectedOptionId, answer.justification].filter(Boolean).join('\n');
    return text.trim() ? [{ file: `${answer.questionId}.txt`, text }] : [];
  });

  if (correction.status !== 'completed') return { excerpts, criteria: [] };
  const criteria = correction.grade.analysis.map((item) => ({
    id: `analysis:${item.questionId}`, label: 'Justificativa de análise', evidence: item.evidence || item.justification,
  }));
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
  const storedCorrection = await col.aiCorrections(await db()).findOne({ _id: attempt._id, userId: attempt.userId });

  let correction: FrontBCorrection;
  if (!storedCorrection) correction = { status: 'not_requested' };
  else if (storedCorrection.status === 'completed' && storedCorrection.grade) {
    correction = { status: 'completed', grade: storedCorrection.grade };
  } else if (normalizeAiCorrectionStatus(storedCorrection.status) === 'queued') correction = { status: 'pending' };
  else correction = { status: 'error' };

  return FrontBAttemptContextSchema.parse({
    contractVersion: FRONT_B_ATTEMPT_CONTRACT_VERSION,
    attempt: {
      id: attempt._id.toHexString(),
      trackId: attempt.trackId,
      trackVersion: attempt.trackVersion,
      submittedAt: attempt.submittedAt.toISOString(),
    },
    exam: toPublicExam(attempt.privateExam),
    answers,
    correction,
    interviewSource: buildInterviewSource(answers, correction),
  });
}
