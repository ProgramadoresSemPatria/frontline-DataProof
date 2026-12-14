import { describe, expect, it, vi } from 'vitest';
import type { GeneratedExam } from '@/domain/question-generator';
import type { CandidateAnswers } from '@/domain/contracts';

vi.mock('server-only', () => ({}));
import { AI_MAX_OUTPUT_TOKENS, correctionPayload, requestAiCorrection } from './ai-grading';

const exam: GeneratedExam = {
  schemaVersion: 1, profile: 'data-engineer', questionBankVersion: 'sintetico-v1',
  questions: [
    { id: 'a1', kind: 'analysis', points: 2, prompt: 'Pergunta sintética.', parameterValues: { secret: 42 },
      rubric: { version: 'a-v1', criteria: [{ id: 'a', description: 'Privado.', maxPoints: 2 }] },
      options: [{ id: 'c', text: 'Correta' }, { id: 'e', text: 'Errada' }], correctOptionId: 'c', wrongAnswerPenalty: 1 / 3 },
  ],
};
const answers: CandidateAnswers = [
  { kind: 'analysis', questionId: 'a1', selectedOptionId: 'c', justification: 'Porque.' },
];
const modelOutput = {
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
    expect(grade).toMatchObject({ functionalityPoints: 50, rubricVersions: { a1: 'a-v1' } });
    expect(grade).not.toHaveProperty('qualityPoints');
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

  it('envia só questões de análise, mesmo em prova antiga com questão prática', () => {
    const legacy = { ...exam, questions: [...exam.questions, { id: 'p1', kind: 'practice', prompt: 'Prática.' }] } as unknown as GeneratedExam;
    const payload = correctionPayload(legacy, answers);
    expect(payload.analysis.map((item) => item.questionId)).toEqual(['a1']);
    expect(JSON.stringify(payload)).not.toContain('Prática.');
  });

  it('recusa JSON inválido e erro de provedor sem expor o corpo da resposta', async () => {
    const bad = vi.fn(async () => new Response('corpo privado', { status: 429 })) as unknown as typeof fetch;
    await expect(requestAiCorrection(exam, answers, 'chave-sintetica', bad)).rejects.toThrow('HTTP 429');
    const invalid = vi.fn(async () => new Response(JSON.stringify({ status: 'completed', output: [{ content: [{ type: 'output_text', text: '{' }] }] }), { status: 200 })) as unknown as typeof fetch;
    await expect(requestAiCorrection(exam, answers, 'chave-sintetica', invalid)).rejects.toThrow();
  });

  it('cobre validações de chave vazia, limite de entrada, status incompleto, saída vazia e respostas ausentes', async () => {
    expect(correctionPayload(exam, [])).toMatchObject({
      analysis: [{ questionId: 'a1', selectedOption: null, justification: '' }],
    });

    await expect(requestAiCorrection(exam, answers, '   ')).rejects.toThrow(/chave OpenAI/);

    const hugeExam: GeneratedExam = { ...exam, questions: exam.questions.map((question) => ({ ...question, prompt: 'x'.repeat(120_001) })) };
    await expect(requestAiCorrection(hugeExam, answers, 'chave-sintetica')).rejects.toThrow(/excede o limite/);

    const incomplete = vi.fn(async () => new Response(JSON.stringify({ status: 'incomplete' }), { status: 200 })) as unknown as typeof fetch;
    await expect(requestAiCorrection(exam, answers, 'chave-sintetica', incomplete)).rejects.toThrow(/não foi concluída/);

    const emptyOutput = vi.fn(async () => new Response(JSON.stringify({ status: 'completed', output: [{}] }), { status: 200 })) as unknown as typeof fetch;
    await expect(requestAiCorrection(exam, answers, 'chave-sintetica', emptyOutput)).rejects.toThrow(/não retornou JSON/);

    const noOutputField = vi.fn(async () => new Response(JSON.stringify({ status: 'completed' }), { status: 200 })) as unknown as typeof fetch;
    await expect(requestAiCorrection(exam, answers, 'chave-sintetica', noOutputField)).rejects.toThrow(/não retornou JSON/);
  });
});
