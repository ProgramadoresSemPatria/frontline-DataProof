/** Interceptação exclusiva do processo E2E; nenhuma chamada externa nem chave real. */
const actualFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (String(url) !== 'https://api.openai.com/v1/responses') return actualFetch(url, options);
  const request = JSON.parse(String(options?.body));
  if (!Array.isArray(request.input)) return actualFetch(url, options);
  if (options?.headers?.Authorization !== 'Bearer e2e-test-key') throw new Error('Chave E2E inesperada.');
  const input = JSON.parse(request.input[0].content);
  const analysis = input.analysis.map((question) => ({
    questionId: question.questionId,
    coherent: Boolean(question.justification.trim()),
    justification: 'Avaliação sintética do fluxo E2E.',
    evidence: question.justification.slice(0, 12),
  }));
  const output = { analysis, manipulation: { detected: false, evidence: '' } };
  return new Response(JSON.stringify({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(output) }] }],
    usage: { input_tokens: 300, output_tokens: 120 } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
};
