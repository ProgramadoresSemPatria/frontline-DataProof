import { describe, expect, it, vi } from 'vitest';
import type { GeneratedExam } from '@/domain/question-generator';
import type { CandidateAnswers } from '@/domain/contracts';

vi.mock('server-only', () => ({}));
import { AI_MAX_OUTPUT_TOKENS, correctionPayload, requestAiCorrection } from './ai-grading';

const exam: GeneratedExam = {
  schemaVersion: 1, profile: 'data-engineer', questionBankVersion: 'sintetico-v1',
  qualityRubric: { version: 'q-v1', criteria: [{ id: 'qualidade', description: 'Critério sintético.', maxPoints: 15 }] },
  questions: [
    { id: 'a1', kind: 'analysis', points: 2, prompt: 'Pergunta sintética.', parameterValues: { secret: 42 },
      rubric: { version: 'a-v1', criteria: [{ id: 'a', description: 'Privado.', maxPoints: 2 }] },
      options: [{ id: 'c', text: 'Correta' }, { id: 'e', text: 'Errada' }], correctOptionId: 'c', wrongAnswerPenalty: 1 / 3 },
    { id: 'p1', kind: 'practice', points: 10, prompt: 'Prática sintética.', parameterValues: { secret: 99 },
      rubric: { version: 'p-v1', criteria: [{ id: 'r', description: 'Resultado.', maxPoints: 10 }] },
      language: 'python', visibleExamples: [] },
  ],
};
const answers: CandidateAnswers = [
  { kind: 'analysis', questionId: 'a1', selectedOptionId: 'c', justification: 'Porque.' },
  { kind: 'practice', questionId: 'p1', code: 'return 1' },
];
const modelOutput = {
  practice: [{ questionId: 'p1', criteria: [{ id: 'r', points: 10, justification: 'Correto.', evidenceLine: 1 }] }],
  quality: { criteria: [{ id: 'qualidade', points: 15, justification: 'Clara.', evidenceLine: 1 }] },
  analysis: [{ questionId: 'a1', coherent: true, justification: 'Coerente.', evidence: 'Porque.' }],
  manipulation: { detected: false, evidence: '' },
};

describe('adaptador OpenAI A7', () => {
  it('envia somente dados necessários, temperatura zero, JSON estrito e guarda a nota validada', async () => {
    const fetcher = vi.fn(async (_url: string, options: RequestInit) => {
      const body = JSON.parse(String(options.body));
      expect(body).toMatchObject({ model: 'gpt-4.1-mini', temperature: 0, store: false,
        max_output_tokens: AI_MAX_OUTPUT_TOKENS,
        text: { format: { type: 'json_schema', strict: true } } });
      expect(options.headers).toMatchObject({ Authorization: 'Bearer chave-sintetica' });
      expect(body.instructions).toContain('prova Data Engineer');
      expect(body.input[0].content).not.toContain('parameterValues');
      expect(body.input[0].content).not.toContain('secret');
      return new Response(JSON.stringify({ status: 'completed', output: [{ content: [{ type: 'output_text', text: JSON.stringify(modelOutput) }] }],
        usage: { input_tokens: 300, output_tokens: 120 } }), { status: 200 });
    }) as unknown as typeof fetch;
    const { grade, usage } = await requestAiCorrection(exam, answers, 'chave-sintetica', fetcher);
    expect(grade).toMatchObject({ functionalityPoints: 50, qualityPoints: 15 });
    expect(usage).toEqual({ inputTokens: 300, outputTokens: 120 });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each(['full-stack', 'ai-engineer'] as const)('usa o Path %s no prompt da correção', async (profile) => {
    const fetcher = vi.fn(async (_url: string, options: RequestInit) => {
      const body = JSON.parse(String(options.body));
      expect(body.instructions).toContain(`Path ${profile}`);
      expect(body.instructions).not.toContain('prova Data Engineer');
      return new Response(JSON.stringify({ status: 'completed', output: [{ content: [{ type: 'output_text', text: JSON.stringify(modelOutput) }] }] }), { status: 200 });
    }) as unknown as typeof fetch;
    await requestAiCorrection({ ...exam, profile }, answers, 'chave-sintetica', fetcher);
  });

  it('recusa rubrica ausente, JSON inválido e erro de provedor sem expor o corpo da resposta', async () => {
    expect(() => correctionPayload({ ...exam, qualityRubric: undefined }, answers)).toThrow(/Rubrica privada/);
    const bad = vi.fn(async () => new Response('corpo privado', { status: 429 })) as unknown as typeof fetch;
    await expect(requestAiCorrection(exam, answers, 'chave-sintetica', bad)).rejects.toThrow('HTTP 429');
    const invalid = vi.fn(async () => new Response(JSON.stringify({ status: 'completed', output: [{ content: [{ type: 'output_text', text: '{' }] }] }), { status: 200 })) as unknown as typeof fetch;
    await expect(requestAiCorrection(exam, answers, 'chave-sintetica', invalid)).rejects.toThrow();
  });

  it('cobre validações de chave vazia, limite de entrada, status incompleto, saída vazia e respostas ausentes', async () => {
    expect(correctionPayload(exam, [])).toMatchObject({
      practice: [{ questionId: 'p1', code: '' }],
      analysis: [{ questionId: 'a1', selectedOption: null, justification: '' }],
    });

    await expect(requestAiCorrection(exam, answers, '   ')).rejects.toThrow(/chave OpenAI/);

    const hugeAnswers: CandidateAnswers = [
      answers[0],
      { kind: 'practice', questionId: 'p1', code: 'x'.repeat(120_001) },
    ];
    await expect(requestAiCorrection(exam, hugeAnswers, 'chave-sintetica')).rejects.toThrow(/excede o limite/);

    const incomplete = vi.fn(async () => new Response(JSON.stringify({ status: 'incomplete' }), { status: 200 })) as unknown as typeof fetch;
    await expect(requestAiCorrection(exam, answers, 'chave-sintetica', incomplete)).rejects.toThrow(/não foi concluída/);

    const emptyOutput = vi.fn(async () => new Response(JSON.stringify({ status: 'completed', output: [{}] }), { status: 200 })) as unknown as typeof fetch;
    await expect(requestAiCorrection(exam, answers, 'chave-sintetica', emptyOutput)).rejects.toThrow(/não retornou JSON/);

    const noOutputField = vi.fn(async () => new Response(JSON.stringify({ status: 'completed' }), { status: 200 })) as unknown as typeof fetch;
    await expect(requestAiCorrection(exam, answers, 'chave-sintetica', noOutputField)).rejects.toThrow(/não retornou JSON/);
  });
});
