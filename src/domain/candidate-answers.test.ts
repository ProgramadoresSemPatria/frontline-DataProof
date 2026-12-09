import { describe, expect, it } from 'vitest';
import { InvalidCandidateAnswersError, validateCandidateAnswers } from './candidate-answers';
import type { GeneratedExam } from './question-generator';

const exam: GeneratedExam = {
  schemaVersion: 1,
  profile: 'data-engineer',
  questionBankVersion: 'de-test-v1',
  questions: [
    {
      id: 'analysis-1', kind: 'analysis', prompt: 'Qual alternativa?', points: 2,
      parameterValues: {}, rubric: { version: 'r1', criteria: [{ id: 'c1', description: 'Teste.', maxPoints: 1 }] },
      options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], correctOptionId: 'a', wrongAnswerPenalty: 1 / 3,
    },
    {
      id: 'practice-1', kind: 'practice', prompt: 'Escreva código.', points: 5,
      parameterValues: {}, rubric: { version: 'r1', criteria: [{ id: 'c1', description: 'Teste.', maxPoints: 1 }] },
      language: 'python', visibleExamples: [{ id: 'ex1', description: 'Um.', input: '1', expectedOutput: '1' }],
    },
  ],
};

describe('respostas da prova', () => {
  it('aceita rascunhos parciais e respostas em branco para envio sem pontuação', () => {
    expect(validateCandidateAnswers(exam, [
      { kind: 'analysis', questionId: 'analysis-1', selectedOptionId: null, justification: '' },
    ])).toHaveLength(1);
    expect(validateCandidateAnswers(exam, [])).toEqual([]);
  });

  it('recusa questão desconhecida, tipo incompatível e alternativa de outra questão', () => {
    expect(() => validateCandidateAnswers(exam, [
      { kind: 'analysis', questionId: 'other', selectedOptionId: 'a', justification: '' },
    ])).toThrow(InvalidCandidateAnswersError);
    expect(() => validateCandidateAnswers(exam, [
      { kind: 'practice', questionId: 'analysis-1', code: 'print(1)' },
    ])).toThrow(InvalidCandidateAnswersError);
    expect(() => validateCandidateAnswers(exam, [
      { kind: 'analysis', questionId: 'analysis-1', selectedOptionId: 'other', justification: '' },
    ])).toThrow(InvalidCandidateAnswersError);
  });

  it('recusa duplicatas e campos de nota enviados pelo cliente', () => {
    const answer = { kind: 'analysis', questionId: 'analysis-1', selectedOptionId: 'a', justification: 'Motivo.' };
    expect(() => validateCandidateAnswers(exam, [answer, answer])).toThrow(/duplicada/);
    expect(() => validateCandidateAnswers(exam, [{ ...answer, score: 100 }])).toThrow();
  });

  it('limita justificativa e código sem executar o conteúdo no servidor', () => {
    expect(() => validateCandidateAnswers(exam, [{
      kind: 'analysis', questionId: 'analysis-1', selectedOptionId: 'a', justification: 'x'.repeat(501),
    }])).toThrow();
    expect(() => validateCandidateAnswers(exam, [{
      kind: 'practice', questionId: 'practice-1', code: 'x'.repeat(100_001),
    }])).toThrow();
  });
});
