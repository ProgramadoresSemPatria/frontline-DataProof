import { describe, expect, it } from 'vitest';
import { checkDecision, decisionSchema, interviewQuestionsSchema, parseInterviewQuestions, type Decision } from './decision';

const decision = (outcome: Decision['outcome'], evidence: Decision['evidence'] = []): Decision => ({
  outcome,
  reason: 'motivo de teste suficiente',
  evidence,
  confidence: 0.9,
  model: 'modelo-teste',
  promptVersion: 'v1',
});

const passed = (signals: string[] = []) => ({ scorePassed: true, signals });
const failed = (signals: string[] = []) => ({ scorePassed: false, signals });

describe('travas da decisão da IA', () => {
  it('aceita aprovação coerente; sinais fracos não impedem', () => {
    expect(checkDecision(passed(['trocou_aba']), decision('aprovar'))).toEqual([]);
  });

  it('recusa aprovar com nota reprovada', () => {
    expect(checkDecision(failed(), decision('aprovar'))).toEqual(['Aprovação com nota ou requisito crítico reprovado']);
  });

  it('recusa aprovar com sinal forte e cita o sinal', () => {
    expect(checkDecision(passed(['dois_rostos']), decision('aprovar'))).toEqual(['Aprovação com sinal forte: dois_rostos']);
  });

  it('anular exige sinal forte e evidência dele', () => {
    expect(checkDecision(passed(['trocou_aba']), decision('anular'))).toHaveLength(2);
    const withEvidence = decision('anular', [{ type: 'camera_virtual', detail: 'OBS Virtual Camera' }]);
    expect(checkDecision(passed(['camera_virtual']), withEvidence)).toEqual([]);
    // Evidência de um sinal forte que a tentativa não registrou não serve.
    expect(checkDecision(passed(['dois_rostos']), withEvidence)).toEqual(['Anulação sem evidência de sinal forte registrado']);
  });

  it('reprovar só com nota reprovada ou sinal forte', () => {
    expect(checkDecision(failed(), decision('reprovar'))).toEqual([]);
    expect(checkDecision(passed(['envio_similar']), decision('reprovar'))).toEqual([]);
    expect(checkDecision(passed(), decision('reprovar'))).toHaveLength(1);
  });
});

describe('schemas da saída da IA', () => {
  it('decisão: recusa confiança fora de 0–1 e campos faltando', () => {
    expect(decisionSchema.safeParse({ ...decision('aprovar'), confidence: 1.5 }).success).toBe(false);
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
