import { describe, expect, it } from 'vitest';
import { decisionSchema, interviewQuestionsSchema, parseInterviewQuestions, resolveDecision, SERVER_DECISION_MODEL } from './decision';
import { decisionSignals } from './decision-readiness';
import { computeScore } from './scoring';

const passingScore = computeScore({ functionality: 0.75, quality: 0.75, defense: 0.75 }, []);
const eventDate = new Date('2026-12-08T12:00:00Z');

describe('decisão determinística', () => {
  it('aprova exatamente no corte, mesmo com alertas de integridade fracos', () => {
    const events = [{ type: 'trocou_aba', at: eventDate }] as const;
    expect(passingScore.total).toBe(75);
    expect(resolveDecision(passingScore, events)).toMatchObject({ outcome: 'aprovar', evidence: [], model: SERVER_DECISION_MODEL });
    expect(resolveDecision(passingScore, events)).toEqual(resolveDecision(passingScore, events));
  });

  it('explica a reprovação abaixo do corte', () => {
    const score = computeScore({ functionality: 0.70, quality: 0.75, defense: 0.75 }, []);
    expect(resolveDecision(score, [])).toMatchObject({ outcome: 'reprovar', reason: expect.stringContaining('abaixo do corte 75'), evidence: [] });
  });

  it('reprova acima do corte se falhar um mínimo ou requisito crítico', () => {
    const score = computeScore({ functionality: 1, quality: 1, defense: 0.49 }, [{ id: 'reexecucao', label: 'Reexecução', passed: false }]);
    expect(score.total).toBeGreaterThan(75);
    expect(resolveDecision(score, [])).toMatchObject({ outcome: 'reprovar', reason: expect.stringMatching(/Reexecução.*Mínimo de 50%/) });
  });

  it('anula com sinal forte e usa o rótulo e a data do evento como evidência', () => {
    const events = [{ type: 'dois_rostos', at: eventDate }] as const;
    const failingScore = computeScore({ functionality: 0, quality: 0, defense: 0 }, []);
    for (const score of [passingScore, failingScore]) {
      expect(resolveDecision(score, events)).toMatchObject({
        outcome: 'anular', evidence: [{ type: 'dois_rostos', detail: 'Mais de um rosto (2026-12-08T12:00:00.000Z)' }],
      });
    }
  });

  it('envio_similar gera alerta de evidência na decisão, mas não reprova nem anula sozinho', () => {
    const events = [{ type: 'envio_similar', at: eventDate }] as const;
    const result = resolveDecision(passingScore, events);
    expect(result).toMatchObject({
      outcome: 'aprovar',
      evidence: [{ type: 'envio_similar', detail: 'Envio similar a outra tentativa (2026-12-08T12:00:00.000Z)' }],
    });
    expect(decisionSignals(events)).toEqual(['envio_similar']);
  });
});

describe('contratos da entrevista e decisão', () => {
  it('decisão: recusa confiança fora de 0–1 e campos faltando', () => {
    expect(decisionSchema.safeParse({ ...resolveDecision(passingScore, []), confidence: 1.5 }).success).toBe(false);
    expect(decisionSchema.safeParse({ outcome: 'aprovar' }).success).toBe(false);
  });

  it('entrevista: exatamente 2 perguntas, cada uma com trecho citado', () => {
    const question = { questionId: 'p1', text: 'Por que deduplicou pela chave X?', quote: 'drop_duplicates' };
    const second = { ...question, questionId: 'p2', quote: 'merge' };
    expect(interviewQuestionsSchema.safeParse({ questions: [question, second] }).success).toBe(true);
    expect(interviewQuestionsSchema.safeParse({ questions: [question] }).success).toBe(false);
    expect(interviewQuestionsSchema.safeParse({ questions: [question, question] }).success).toBe(false);
  });

  it('aceita duas perguntas ancoradas em trechos distintos da entrega', () => {
    const source = { excerpts: [
      { file: 'clean', text: 'pedido-17,loja-B,2026-12-01,2,1200' },
      { file: 'dailyRevenue', text: '2026-12-01,loja-B,2400,1' },
    ], criteria: [] };
    const questions = { questions: [
      { questionId: 'p1', text: 'Como decidiu tratar pedido-17 ao deduplicar?', quote: 'pedido-17' },
      { questionId: 'p2', text: 'Como chegou à receita 2400 da loja B?', quote: 'loja-B,2400' },
    ] };
    expect(parseInterviewQuestions(questions, source)).toEqual(questions);
    expect(() => parseInterviewQuestions({ questions: [questions.questions[0], { ...questions.questions[1], quote: 'linha inventada' }] }, source)).toThrow();
    expect(() => parseInterviewQuestions({ questions: [questions.questions[0], { ...questions.questions[1], quote: 'pedido-17' }] }, source)).toThrow();
  });
});
