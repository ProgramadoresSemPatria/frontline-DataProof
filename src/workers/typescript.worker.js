const postResult = self.postMessage.bind(self);

function disableNetwork() {
  const deny = () => { throw new Error('A execução do código não permite acesso à rede.'); };
  for (const key of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'WebTransport', 'RTCPeerConnection', 'Worker', 'SharedWorker', 'importScripts', 'postMessage', 'close']) {
    try { Object.defineProperty(self, key, { configurable: false, writable: false, value: deny }); } catch {}
  }
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]));
  return value;
}

self.onmessage = ({ data }) => {
  if (data?.type !== 'run') return;
  const { runId, code, examples } = data;
  try {
    postResult({ type: 'status', runId, message: 'executing' });
    importScripts('/browser-runtime/typescript/typescript.js');
    disableNetwork();
    if (/\b(?:import|require)\b/.test(code)) throw new Error('Importações de módulos não são permitidas no executor local.');
    const tsCode = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    if (/\bimport\s*\(/.test(tsCode)) throw new Error('Importações dinâmicas não são permitidas no executor local.');
    const sandboxModule = { exports: {} };
    new Function('module', 'exports', `'use strict';\n${tsCode}`)(sandboxModule, sandboxModule.exports);
    const handle = sandboxModule.exports.handle;
    if (typeof handle !== 'function') throw new Error('Defina a função handle(request).');
    const results = examples.map(example => {
      const actual = handle(JSON.parse(example.input));
      const expected = JSON.parse(example.expectedOutput);
      const passed = JSON.stringify(stable(actual)) === JSON.stringify(stable(expected));
      return { id: example.id, passed, output: JSON.stringify(actual) };
    });
    postResult({ type: 'result', runId, results, output: results.map(result => `${result.passed ? '✓' : '✗'} ${result.id}: ${result.output}`).join('\n') });
  } catch (error) {
    postResult({ type: 'result', runId, error: String(error?.message ?? error), results: [] });
  }
};
