import { CandidateAnswersSchema, withoutLegacyPractice, type CandidateAnswers } from './contracts';
import type { GeneratedExam } from './question-generator';

export class InvalidCandidateAnswersError extends Error {
  constructor() {
    super('As respostas não correspondem às questões desta prova.');
  }
}

/**
 * Valida respostas como dados do candidato: IDs e tipos pertencem à prova, sem notas controladas pelo cliente.
 * Respostas `practice` de tentativas antigas são ignoradas.
 */
export function validateCandidateAnswers(exam: GeneratedExam, input: unknown): CandidateAnswers {
  const answers = CandidateAnswersSchema.parse(withoutLegacyPractice(input));
  const questions = new Map(exam.questions.map((question) => [question.id, question]));

  for (const answer of answers) {
    const question = questions.get(answer.questionId);
    if (!question || question.kind !== answer.kind) throw new InvalidCandidateAnswersError();
    if (answer.selectedOptionId !== null
      && !question.options.some((option) => option.id === answer.selectedOptionId)) {
      throw new InvalidCandidateAnswersError();
    }
  }

  return answers;
}
