import { describe, expect, it } from 'vitest';
import { checkDecision, decisionSchema, interviewQuestionsSchema, type Decision } from './decision';

const d = (outcome: Decision['outcome'], evidence: Decision['evidence'] = []): Decision =>
  ({ outcome, reason: 'motivo de teste suficiente', evidence, confidence: 0.9, model: 'm', promptVersion: 'v1' });

describe('decisão da IA: travas', () => {
  it('aceita aprovação coerente e sinais fracos não impedem', () => {
    expect(checkDecision({ scorePassed: true, signals: ['trocou_aba'] }, d('aprovar'))).toEqual([]);
  });
  it('recusa aprovar com nota reprovada ou sinal forte', () => {
    expect(checkDecision({ scorePassed: false, signals: [] }, d('aprovar'))).toHaveLength(1);
    expect(checkDecision({ scorePassed: true, signals: ['dois_rostos'] }, d('aprovar'))[0]).toMatch(/dois_rostos/);
  });
  it('anular exige sinal forte e evidência dele', () => {
    expect(checkDecision({ scorePassed: true, signals: ['trocou_aba'] }, d('anular'))).toHaveLength(2);
    expect(checkDecision({ scorePassed: true, signals: ['camera_virtual'] }, d('anular', [{ type: 'camera_virtual', detail: 'OBS' }]))).toEqual([]);
  });
  it('reprovar só com nota reprovada ou sinal forte', () => {
    expect(checkDecision({ scorePassed: false, signals: [] }, d('reprovar'))).toEqual([]);
    expect(checkDecision({ scorePassed: true, signals: [] }, d('reprovar'))).toHaveLength(1);
  });
});

describe('schemas da saída da IA', () => {
  it('decisão: recusa confiança fora de 0–1 e campo faltando', () => {
    expect(decisionSchema.safeParse({ ...d('aprovar'), confidence: 1.5 }).success).toBe(false);
    expect(decisionSchema.safeParse({ outcome: 'aprovar' }).success).toBe(false);
  });
  it('entrevista: exatamente 2 perguntas, cada uma com trecho citado', () => {
    const q = { text: 'Por que deduplicou pela chave X?', quote: 'drop_duplicates', questionId: 'p1' };
    expect(interviewQuestionsSchema.safeParse({ questions: [q, q] }).success).toBe(true);
    expect(interviewQuestionsSchema.safeParse({ questions: [q] }).success).toBe(false);
  });
});
