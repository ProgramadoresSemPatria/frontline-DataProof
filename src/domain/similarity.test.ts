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

const sampleCode = `
def limpar_vendas(registros):
    vistos = set()
    saida = []
    for linha in registros:
        chave = (linha["pedido_id"], linha["loja_id"])
        if chave in vistos:
            continue
        vistos.add(chave)
        receita = int(linha["quantidade"]) * int(linha["preco_unitario"])
        saida.append({"pedido_id": linha["pedido_id"], "loja_id": linha["loja_id"], "receita": receita})
    return saida
`;

const answersA: CandidateAnswers = [
  { kind: 'practice', questionId: 'q1', code: sampleCode },
  { kind: 'analysis', questionId: 'q2', selectedOptionId: 'a', justification: 'Deduplicamos por pedido e loja antes de somar a receita diária.' },
];

const answersFormattedDifferently: CandidateAnswers = [
  {
    kind: 'practice',
    questionId: 'q1',
    code: `# comentário adicionado\n${sampleCode.replace(/    /g, '  ').toUpperCase()}`,
  },
  { kind: 'analysis', questionId: 'q2', selectedOptionId: 'a', justification: 'Deduplicamos por pedido e loja antes de somar a receita diaria.' },
];

const answersDifferent: CandidateAnswers = [
  {
    kind: 'practice',
    questionId: 'q1',
    code: `
SELECT store_code, sale_date, SUM(units * unit_price_cents) AS gross_total
FROM staging_orders
WHERE canceled_at IS NULL
GROUP BY store_code, sale_date
HAVING COUNT(*) >= 1
ORDER BY sale_date DESC, store_code ASC;
`,
  },
  { kind: 'analysis', questionId: 'q2', selectedOptionId: 'b', justification: 'A agregação SQL filtra cancelamentos e ordena por data.' },
];

describe('similaridade entre envios da mesma trilha (P42)', () => {
  it('detecta envios idênticos ou com variações de formatação e comentários', () => {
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
      { kind: 'practice', questionId: 'q1', code: 'return 1' },
    ];
    const shortMatch = findSimilarSubmissions(
      { attemptId: 'att-4', userId: 'user-4', answers: shortAnswers },
      [{ attemptId: 'att-5', userId: 'user-5', answers: shortAnswers }],
    );
    expect(shortMatch).toEqual([]);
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
