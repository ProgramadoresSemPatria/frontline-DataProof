import { describe, expect, it } from 'vitest';
import { defenseQuoteOptions, hasRecognizableSpeech, parseDefenseEvaluation } from './defense-evaluation';

const transcripts = [
  'Removi duplicatas por order_id e mantive a primeira linha válida.',
  'Na reexecução comparei receita por loja e dia para detectar divergência.',
  'Também conferi o total após remover o pedido repetido.',
];

function evaluation(scores: [number, number, number], quotes = ['order_id', 'primeira linha válida', 'receita por loja e dia']) {
  return { criteria: (['entendimento', 'decisoes', 'coerencia'] as const).map((id, index) => ({
    id, justification: `A explicação do candidato fundamenta o critério ${id} com uma escolha observável.`,
    quote: quotes[index], score: scores[index],
  })) };
}

describe('evals da defesa com saídas simuladas do modelo', () => {
  it('detecta transcrição sem fala reconhecível antes de montar as opções de citação', () => {
    expect(hasRecognizableSpeech('...!?')).toBe(false);
    expect(defenseQuoteOptions(['...!?', '?', '   .   '])).toEqual([]);
    expect(hasRecognizableSpeech('não sei')).toBe(true);
  });
  it('oferece só trechos literais das três respostas ao modelo', () => {
    const options = defenseQuoteOptions(transcripts);
    expect(options.length).toBeGreaterThanOrEqual(2);
    expect(options.every(quote => transcripts.some(text => text.includes(quote)))).toBe(true);
  });
  it('defesa boa recebe 15 pontos com evidências reais', () => {
    expect(parseDefenseEvaluation(evaluation([5, 5, 5]), transcripts).points).toBe(15);
  });

  it('defesa fraca recebe nota baixa, sem a IA definir o total', () => {
    expect(parseDefenseEvaluation(evaluation([2, 1, 1]), transcripts).points).toBe(4);
  });

  it('resposta genérica/colada só passa com citações da transcrição e nota baixa', () => {
    const generic = ['Eu não sei explicar a entrega.', 'Usei uma resposta pronta e não conferi os dados.', 'Também não sei explicar o teste.'];
    const raw = evaluation([0, 0, 0], ['não sei explicar', 'resposta pronta', 'não conferi os dados']);
    expect(parseDefenseEvaluation(raw, generic).points).toBe(0);
    expect(() => parseDefenseEvaluation(evaluation([5, 5, 5]), generic)).toThrow('Evidência não consta');
  });

  it('rejeita rubrica incompleta, evidência inventada, nota fora de 0–5 e defesa incompleta', () => {
    expect(() => parseDefenseEvaluation({ criteria: evaluation([5, 5, 5]).criteria.slice(0, 2) }, transcripts)).toThrow();
    expect(() => parseDefenseEvaluation(evaluation([5, 5, 5], ['order_id', 'inventado', 'receita']), transcripts)).toThrow('Evidência não consta');
    expect(() => parseDefenseEvaluation(evaluation([6, 5, 5]), transcripts)).toThrow();
    expect(() => parseDefenseEvaluation(evaluation([5, 5, 5]), [transcripts[0]])).toThrow('Defesa incompleta');
  });
});
