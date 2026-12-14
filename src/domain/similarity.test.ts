import { describe, expect, it } from 'vitest';
import type { CandidateAnswers } from './contracts';
import { clientEventSchema } from './integrity';
import {
  buildShingles,
  extractComparableText,
  findSimilarSubmissions,
  formatSimilarityEvidence,
  jaccardSimilarity,
  tokenizeNormalized,
} from './similarity';

const justification1 = 'Deduplico os registros pela chave de pedido e loja antes de somar a receita diária, porque o lote reenviado repete linhas e a soma ficaria inflada.';
const justification2 = 'Verifico que a reexecução do mesmo lote mantém o total por loja e data, comparando a contagem de chaves únicas com a saída anterior.';

const answersA: CandidateAnswers = [
  { kind: 'analysis', questionId: 'q1', selectedOptionId: 'a', justification: justification1 },
  { kind: 'analysis', questionId: 'q2', selectedOptionId: 'a', justification: justification2 },
];

const answersFormattedDifferently: CandidateAnswers = [
  { kind: 'analysis', questionId: 'q1', selectedOptionId: 'b', justification: justification1.toUpperCase().replace('diária', 'diaria') },
  { kind: 'analysis', questionId: 'q2', selectedOptionId: 'a', justification: `  ${justification2.replace(/ /g, '   ')}` },
];

const answersDifferent: CandidateAnswers = [
  { kind: 'analysis', questionId: 'q1', selectedOptionId: 'c', justification: 'O filtro de cancelamentos precisa vir antes da agregação, senão pedidos estornados entram no faturamento do dia e distorcem o relatório.' },
  { kind: 'analysis', questionId: 'q2', selectedOptionId: 'b', justification: 'Prefiro particionar por data de venda para que o reprocessamento substitua apenas o dia afetado sem reescrever o histórico inteiro.' },
];

/** Tentativas antigas no Mongo ainda podem trazer itens de código; eles não entram na comparação. */
const legacyCode = { kind: 'practice', questionId: 'q0', code: 'def limpar(registros):\n    return sorted(set(registros))\n' } as unknown as CandidateAnswers[number];

describe('similaridade entre envios da mesma trilha (P42)', () => {
  it('detecta justificativas iguais com variações de caixa, acento e espaçamento', () => {
    const matches = findSimilarSubmissions(
      { attemptId: 'att-2', userId: 'user-2', answers: answersFormattedDifferently },
      [{ attemptId: 'att-1', userId: 'user-1', answers: answersA }],
    );
    expect(matches).toHaveLength(1);
    expect(matches[0].peerAttemptId).toBe('att-1');
    expect(matches[0].similarity).toBeGreaterThanOrEqual(0.8);
    expect(formatSimilarityEvidence(matches[0])).toMatch(/Similaridade de \d+% com a tentativa att-1\./);
  });

  it('não gera alerta para envios distintos', () => {
    const matches = findSimilarSubmissions(
      { attemptId: 'att-3', userId: 'user-3', answers: answersDifferent },
      [{ attemptId: 'att-1', userId: 'user-1', answers: answersA }],
    );
    expect(matches).toEqual([]);
  });

  it('ignora envios anteriores do mesmo usuário e respostas curtas demais', () => {
    const sameUser = findSimilarSubmissions(
      { attemptId: 'att-2', userId: 'user-1', answers: answersA },
      [{ attemptId: 'att-1', userId: 'user-1', answers: answersA }],
    );
    expect(sameUser).toEqual([]);

    const shortAnswers: CandidateAnswers = [
      { kind: 'analysis', questionId: 'q1', selectedOptionId: 'a', justification: 'Removi duplicatas.' },
    ];
    const shortMatch = findSimilarSubmissions(
      { attemptId: 'att-4', userId: 'user-4', answers: shortAnswers },
      [{ attemptId: 'att-5', userId: 'user-5', answers: shortAnswers }],
    );
    expect(shortMatch).toEqual([]);
  });

  it('compara só justificativas e ignora código de tentativas antigas', () => {
    expect(extractComparableText([legacyCode, ...answersA])).toBe(`${justification1}\n${justification2}`);
    const onlyLegacy = [legacyCode, legacyCode, legacyCode] as CandidateAnswers;
    expect(findSimilarSubmissions(
      { attemptId: 'att-6', userId: 'user-6', answers: onlyLegacy },
      [{ attemptId: 'att-7', userId: 'user-7', answers: onlyLegacy }],
      { minTokens: 1 },
    )).toEqual([]);
  });

  it('lida com entradas vazias de forma segura', () => {
    expect(extractComparableText(undefined)).toBe('');
    expect(tokenizeNormalized('')).toEqual([]);
    expect(buildShingles(['a', 'b']).size).toBe(0);
    expect(jaccardSimilarity(new Set(), new Set(['a']))).toBe(0);
  });

  it('impede que o cliente forje o evento envio_similar', () => {
    expect(clientEventSchema.safeParse({ type: 'envio_similar' }).success).toBe(false);
  });
});
