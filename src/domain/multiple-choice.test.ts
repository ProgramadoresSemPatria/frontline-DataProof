import { describe, expect, it } from 'vitest';
import { evaluateMultipleChoice, type AnalysisAnswer } from './multiple-choice';
import type { GeneratedAnalysisQuestion } from './question-generator';

const question = (overrides: Partial<GeneratedAnalysisQuestion> = {}): GeneratedAnalysisQuestion => ({
  id: 'analise-1',
  kind: 'analysis',
  prompt: 'Qual alternativa está correta?',
  points: 3,
  parameterValues: {},
  rubric: { version: 'rubrica-v1', criteria: [{ id: 'justificativa', description: 'Justificativa', maxPoints: 1 }] },
  options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }],
  correctOptionId: 'a',
  wrongAnswerPenalty: 1 / 3,
  ...overrides,
});

const answer = (selectedOptionId: string | null, questionId = 'analise-1'): AnalysisAnswer => ({
  kind: 'analysis',
  questionId,
  selectedOptionId,
  justification: '',
});

describe('correção automática de múltipla escolha', () => {
  it('atribui todos os pontos à alternativa correta', () => {
    expect(evaluateMultipleChoice([question()], [answer('a')])).toMatchObject({
      earnedPoints: 3,
      maxPoints: 3,
      score: 1,
      answers: [{ correct: true, earnedPoints: 3 }],
    });
  });

  it('desconta a fração configurada em uma resposta errada', () => {
    expect(evaluateMultipleChoice([question()], [answer('b')])).toMatchObject({
      earnedPoints: 2,
      score: 0.67,
      answers: [{ correct: false, earnedPoints: 2 }],
    });
  });

  it('dá zero para questão omitida ou sem alternativa selecionada', () => {
    expect(evaluateMultipleChoice([question()], [])).toMatchObject({ earnedPoints: 0, score: 0 });
    expect(evaluateMultipleChoice([question()], [answer(null)])).toMatchObject({ earnedPoints: 0, score: 0 });
  });

  it('limita a nota por questão entre zero e o máximo', () => {
    const fullPenalty = question({ wrongAnswerPenalty: 1 });
    const noPenalty = question({ wrongAnswerPenalty: 0 });

    expect(evaluateMultipleChoice([fullPenalty], [answer('b')]).earnedPoints).toBe(0);
    expect(evaluateMultipleChoice([noPenalty], [answer('b')]).earnedPoints).toBe(3);
    expect(evaluateMultipleChoice([question()], [answer('a')]).earnedPoints).toBeLessThanOrEqual(3);
  });

  it('soma pontos e mantém o resultado dentro do intervalo da prova', () => {
    const second = question({ id: 'analise-2', points: 2, correctOptionId: 'b' });
    const result = evaluateMultipleChoice([question(), second], [answer('a'), answer('a', 'analise-2')]);

    expect(result).toMatchObject({ earnedPoints: 4.33, maxPoints: 5, score: 0.87 });
    expect(result.earnedPoints).toBeGreaterThanOrEqual(0);
    expect(result.earnedPoints).toBeLessThanOrEqual(result.maxPoints);
  });

  it('retorna zero quando não há questões de análise', () => {
    expect(evaluateMultipleChoice([], [])).toEqual({
      answers: [],
      earnedPoints: 0,
      maxPoints: 0,
      score: 0,
    });
  });

  it('recusa resposta duplicada, questão desconhecida e alternativa inválida', () => {
    expect(() => evaluateMultipleChoice([question()], [answer('a'), answer('b')])).toThrow(/duplicada/);
    expect(() => evaluateMultipleChoice([question()], [answer('a', 'missing')])).toThrow(/desconhecida/);
    expect(() => evaluateMultipleChoice([question()], [answer('missing')])).toThrow(/Alternativa desconhecida/);
  });
});
