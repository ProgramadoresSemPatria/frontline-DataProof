import type { CandidateAnswer } from './contracts';
import type { GeneratedAnalysisQuestion } from './question-generator';

export type AnalysisAnswer = Extract<CandidateAnswer, { kind: 'analysis' }>;

export type MultipleChoiceResult = {
  questionId: string;
  selectedOptionId: string | null;
  correct: boolean;
  earnedPoints: number;
  maxPoints: number;
};

export type MultipleChoiceEvaluation = {
  answers: MultipleChoiceResult[];
  earnedPoints: number;
  maxPoints: number;
  score: number;
};

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Avalia respostas de análise no servidor; questão e gabarito vêm da prova privada. */
export function evaluateMultipleChoice(
  questions: GeneratedAnalysisQuestion[],
  answers: AnalysisAnswer[],
): MultipleChoiceEvaluation {
  const answersByQuestion = new Map<string, AnalysisAnswer>();

  for (const answer of answers) {
    if (answersByQuestion.has(answer.questionId)) {
      throw new Error(`Resposta duplicada para a questão ${answer.questionId}.`);
    }
    answersByQuestion.set(answer.questionId, answer);
  }

  const knownQuestionIds = new Set(questions.map((question) => question.id));
  for (const questionId of answersByQuestion.keys()) {
    if (!knownQuestionIds.has(questionId)) {
      throw new Error(`Resposta recebida para questão desconhecida: ${questionId}.`);
    }
  }

  const results = questions.map((question) => {
    const answer = answersByQuestion.get(question.id);
    const selectedOptionId = answer?.selectedOptionId ?? null;
    const selectedOptionExists = selectedOptionId === null
      || question.options.some((option) => option.id === selectedOptionId);

    if (!selectedOptionExists) {
      throw new Error(`Alternativa desconhecida para a questão ${question.id}.`);
    }

    const correct = selectedOptionId !== null && selectedOptionId === question.correctOptionId;
    const earnedPoints = correct
      ? question.points
      : selectedOptionId === null
        ? 0
        : Math.max(0, question.points * (1 - question.wrongAnswerPenalty));

    return {
      questionId: question.id,
      selectedOptionId,
      correct,
      earnedPoints: Math.min(question.points, round2(earnedPoints)),
      maxPoints: question.points,
    };
  });

  const maxPoints = results.reduce((total, result) => total + result.maxPoints, 0);
  const earnedPoints = Math.min(
    maxPoints,
    round2(results.reduce((total, result) => total + result.earnedPoints, 0)),
  );

  return {
    answers: results,
    earnedPoints,
    maxPoints,
    score: maxPoints === 0 ? 0 : round2(earnedPoints / maxPoints),
  };
}
