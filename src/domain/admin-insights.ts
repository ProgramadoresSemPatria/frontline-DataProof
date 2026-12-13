import type { CandidateAnswers } from './contracts';
import type { GeneratedExam } from './question-generator';
import type { GradedCorrection } from './ai-correction';
import { TRACK_IDS, type TrackId } from './tracks';

export type InsightAttempt = {
  id: string;
  userId: string;
  trackId: TrackId;
  privateExam?: GeneratedExam;
  candidateAnswers?: CandidateAnswers;
};
export type InsightCorrection = { attemptId: string; grade: GradedCorrection };

type CriterionResult = { trackId: TrackId; bankVersion: string; rubricVersion: string; questionId: string; criterionId: string; label: string; earned: number; maximum: number };

/** Resume somente resultados, sem devolver código, justificativas, gabarito ou rubricas completas. */
export function summarizeAdminInsights(attempts: InsightAttempt[], corrections: InsightCorrection[]) {
  const byAttempt = new Map(corrections.map((correction) => [correction.attemptId, correction.grade]));
  const popularity = TRACK_IDS.map((trackId) => {
    const selected = attempts.filter((attempt) => attempt.trackId === trackId);
    return { trackId, attempts: selected.length, candidates: new Set(selected.map((attempt) => attempt.userId)).size };
  });
  const candidateRows = new Map<string, { userId: string; trackId: TrackId; successes: number; errors: number; assessed: number; majorSuccess: string; majorError: string; successRatio: number; errorRatio: number }>();
  const criteria: CriterionResult[] = [];
  let correctedAttempts = 0;

  for (const attempt of attempts) {
    const grade = byAttempt.get(attempt.id);
    const exam = attempt.privateExam;
    if (!grade || !exam || !attempt.candidateAnswers || exam.profile !== attempt.trackId
      || grade.questionBankVersion !== exam.questionBankVersion) continue;
    correctedAttempts++;
    const answers = new Map(attempt.candidateAnswers.map((answer) => [answer.questionId, answer]));
    let successes = 0;
    let errors = 0;
    let assessed = 0;
    const successesByItem: { label: string; ratio: number }[] = [];
    const errorsByItem: { label: string; ratio: number }[] = [];
    for (const question of exam.questions) {
      if (question.kind === 'analysis') {
        const answer = answers.get(question.id);
        if (answer?.kind !== 'analysis' || answer.selectedOptionId === null) continue;
        assessed++;
        if (answer.selectedOptionId === question.correctOptionId) {
          successes++;
          successesByItem.push({ label: `Análise: ${question.id}`, ratio: 1 });
        } else {
          errors++;
          errorsByItem.push({ label: `Análise: ${question.id}`, ratio: 0 });
        }
        continue;
      }
      const result = grade.practice.find((item) => item.questionId === question.id);
      if (!result || grade.rubricVersions[question.id] !== question.rubric.version) continue;
      for (const rubricCriterion of question.rubric.criteria) {
        const scored = result.criteria.find((item) => item.id === rubricCriterion.id);
        if (!scored || !Number.isFinite(scored.points) || scored.points < 0 || scored.points > rubricCriterion.maxPoints) continue;
        const ratio = scored.points / rubricCriterion.maxPoints;
        assessed++;
        const label = `${rubricCriterion.description} (${question.id})`;
        if (ratio >= 0.8) {
          successes++;
          successesByItem.push({ label, ratio });
        }
        if (ratio < 0.5) {
          errors++;
          errorsByItem.push({ label, ratio });
        }
        criteria.push({ trackId: attempt.trackId, bankVersion: exam.questionBankVersion,
          rubricVersion: question.rubric.version, questionId: question.id, criterionId: rubricCriterion.id,
          label: rubricCriterion.description, earned: scored.points, maximum: rubricCriterion.maxPoints });
      }
    }
    const candidateKey = JSON.stringify([attempt.userId, attempt.trackId]);
    const candidate = candidateRows.get(candidateKey) ?? { userId: attempt.userId, trackId: attempt.trackId,
      successes: 0, errors: 0, assessed: 0, majorSuccess: '—', majorError: '—', successRatio: -1, errorRatio: 2 };
    candidate.successes += successes;
    candidate.errors += errors;
    candidate.assessed += assessed;
    const majorSuccess = successesByItem.sort((a, b) => b.ratio - a.ratio)[0];
    if (majorSuccess && majorSuccess.ratio > candidate.successRatio) {
      candidate.majorSuccess = majorSuccess.label;
      candidate.successRatio = majorSuccess.ratio;
    }
    const majorError = errorsByItem.sort((a, b) => a.ratio - b.ratio)[0];
    if (majorError && majorError.ratio < candidate.errorRatio) {
      candidate.majorError = majorError.label;
      candidate.errorRatio = majorError.ratio;
    }
    candidateRows.set(candidateKey, candidate);
  }

  const grouped = new Map<string, { trackId: TrackId; bankVersion: string; questionId: string; label: string; attempts: number; ratioSum: number }>();
  for (const item of criteria) {
    const key = JSON.stringify([item.trackId, item.bankVersion, item.rubricVersion, item.questionId, item.criterionId]);
    const row = grouped.get(key) ?? { trackId: item.trackId, bankVersion: item.bankVersion, questionId: item.questionId, label: item.label, attempts: 0, ratioSum: 0 };
    row.attempts++;
    row.ratioSum += item.earned / item.maximum;
    grouped.set(key, row);
  }
  const criterionRows = [...grouped.values()].map((item) => ({
    trackId: item.trackId, bankVersion: item.bankVersion, questionId: item.questionId, label: item.label,
    attempts: item.attempts, averagePercent: Math.round(item.ratioSum / item.attempts * 100),
  }));
  return { popularity, correctedAttempts,
    strongest: criterionRows.filter((item) => item.averagePercent >= 80).sort((a, b) => b.averagePercent - a.averagePercent).slice(0, 5),
    weakest: criterionRows.filter((item) => item.averagePercent < 50).sort((a, b) => a.averagePercent - b.averagePercent).slice(0, 5),
    candidates: [...candidateRows.values()].sort((a, b) => b.errors - a.errors).slice(0, 30),
    totalCandidates: candidateRows.size };
}
