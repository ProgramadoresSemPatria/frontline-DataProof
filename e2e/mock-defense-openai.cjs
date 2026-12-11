/** Provedor local do E2E: exige áudio decodificável com sinal antes de devolver fala. */
// O preload do Node usa CommonJS antes do Next iniciar.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { spawnSync } = require('node:child_process');

const realFetch = globalThis.fetch;
const transcript = 'Removi os pedidos repetidos pela chave do pedido e comparei a receita antes e depois da limpeza.';

globalThis.fetch = async (url, options) => {
  if (String(url) === 'https://api.openai.com/v1/audio/transcriptions') {
    if (options?.headers?.authorization !== 'Bearer e2e-test-key') throw new Error('Chave E2E inesperada.');
    const file = options.body.get('file');
    const bytes = Buffer.from(await file.arrayBuffer());
    const decoded = spawnSync('ffmpeg', ['-loglevel', 'error', '-i', 'pipe:0', '-ac', '1', '-ar', '16000', '-f', 'f32le', 'pipe:1'],
      { input: bytes, maxBuffer: 16 * 1024 * 1024 });
    if (decoded.status !== 0 || decoded.stdout.length < 32_000) throw new Error('Microfone falso não produziu áudio decodificável.');
    let power = 0;
    const samples = decoded.stdout.length / 4;
    for (let offset = 0; offset < decoded.stdout.length; offset += 4) {
      const sample = decoded.stdout.readFloatLE(offset);
      power += sample * sample;
    }
    if (Math.sqrt(power / samples) < 0.005) throw new Error('Microfone falso produziu apenas silêncio.');
    return new Response(JSON.stringify({ text: transcript }), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  if (String(url) === 'https://api.openai.com/v1/responses') {
    if (options?.headers?.authorization !== 'Bearer e2e-test-key') throw new Error('Chave E2E inesperada.');
    const request = JSON.parse(String(options.body));
    const name = request.text?.format?.name;
    const input = JSON.parse(request.input);
    // Somente a fixture INT7 marca a entrega para contar as chamadas no teste entre processos.
    const marker = (input.excerpts ?? input.delivery)?.[0]?.file?.match(/^int7-([a-f0-9]{24})$/);
    if (marker) {
      const { appendFile } = await import('node:fs/promises');
      const { tmpdir } = await import('node:os');
      const { join } = await import('node:path');
      await appendFile(join(tmpdir(), `dataproof-int7-${marker[1]}.log`), `${name}\n`);
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    let output;
    if (name === 'interview_questions') {
      const source = input;
      const quotes = [...new Set(source.excerpts.map((item) => item.text.trim()).filter(Boolean))];
      if (quotes.length === 1 && quotes[0].length > 1) quotes.push(quotes[0].slice(0, Math.ceil(quotes[0].length / 2)));
      if (quotes.length < 2) throw new Error('Entrevista sem dois trechos distintos da entrega.');
      output = { questions: [
        { questionId: 'q1', text: 'Por que você escolheu essa transformação para os dados?', quote: quotes[0] },
        { questionId: 'q2', text: 'Como você testaria se a reexecução mantém o resultado?', quote: quotes[1] },
      ] };
    } else if (name === 'defense_followup') {
      if (!input.transcripts.every((item) => item === transcript)) throw new Error('Acompanhamento sem as falas transcritas.');
      const quote = input.allowedQuotes?.speech?.[0];
      const deliveryQuote = input.allowedQuotes?.delivery?.[0];
      if (!quote || !deliveryQuote || !input.transcripts.some((item) => item.includes(quote)) ||
        !input.excerpts.some((item) => item.text.includes(deliveryQuote))) {
        throw new Error('Acompanhamento sem citações permitidas e literais.');
      }
      output = {
        questionId: 'acompanhamento',
        text: `Você disse: "${quote}". Como verificou o efeito disso na receita da loja?`,
        quote, deliveryQuote,
      };
    } else if (name === 'defense_rubric') {
      if (input.answers.length !== 3 || input.answers.some((item) => item.transcript !== transcript)) {
        throw new Error('A rubrica não recebeu toda a conversa.');
      }
      output = { criteria: ['entendimento', 'decisoes', 'coerencia'].map((id) => ({
        id, justification: 'A fala sintética explica uma decisão da entrega e sua verificação.',
        quote: input.allowedQuotes[0], score: 3,
      })) };
    } else throw new Error(`Chamada de IA inesperada no E2E: ${name}`);
    return new Response(JSON.stringify({ output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(output) }] }] }),
      { status: 200, headers: { 'content-type': 'application/json' } });
  }
  return realFetch(url, options);
};
