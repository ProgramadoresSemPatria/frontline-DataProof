/** Interceptação exclusiva do processo E2E; nenhuma chamada externa nem chave real. */
const actualFetch = globalThis.fetch;
const firstEvidenceLine = (code) => {
  const index = code.split(/\r?\n/).findIndex((line) => line.trim());
  return index < 0 ? 0 : index + 1;
};
globalThis.fetch = async (url, options) => {
  if (String(url) !== 'https://api.openai.com/v1/responses') return actualFetch(url, options);
  const request = JSON.parse(String(options?.body));
  if (!Array.isArray(request.input)) return actualFetch(url, options);
  if (options?.headers?.Authorization !== 'Bearer e2e-test-key') throw new Error('Chave E2E inesperada.');
  const input = JSON.parse(request.input[0].content);
  // F12: a marca na resposta do aluno simula queda do provedor de IA (falha de infraestrutura).
  if (request.input[0].content.includes('E2E_FALHA_INFRA')) {
    return new Response(JSON.stringify({ error: { message: 'Serviço indisponível (simulado).' } }), { status: 503, headers: { 'Content-Type': 'application/json' } });
  }
  const practice = input.practice.map((question) => ({
    questionId: question.questionId,
    criteria: question.rubric.criteria.map((criterion) => ({
      id: criterion.id,
      points: question.code.trim() && !question.code.includes('while True') ? criterion.maxPoints : 0,
      justification: 'Avaliação sintética do fluxo E2E.',
      evidenceLine: firstEvidenceLine(question.code),
    })),
  }));
  const allCode = input.practice.map((question) => question.code).join('\n');
  const quality = { criteria: input.qualityRubric.criteria.map((criterion) => ({
    id: criterion.id,
    points: allCode.trim() ? criterion.maxPoints : 0,
    justification: 'Avaliação sintética do fluxo E2E.',
    evidenceLine: firstEvidenceLine(allCode),
  })) };
  const analysis = input.analysis.map((question) => ({
    questionId: question.questionId,
    coherent: Boolean(question.justification.trim()),
    justification: 'Avaliação sintética do fluxo E2E.',
    evidence: question.justification.slice(0, 12),
  }));
  const output = { practice, quality, analysis, manipulation: { detected: false, evidence: '' } };
  return new Response(JSON.stringify({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(output) }] }],
    usage: { input_tokens: 300, output_tokens: 120 } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
};
