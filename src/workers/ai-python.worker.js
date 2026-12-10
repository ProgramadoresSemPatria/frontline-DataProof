let pyodidePromise;
const postResult = self.postMessage.bind(self);

function disableNetwork() {
  const deny = () => { throw new Error('A execução do código não permite acesso à rede.'); };
  for (const key of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'WebTransport', 'RTCPeerConnection', 'Worker', 'SharedWorker', 'importScripts']) {
    try { Object.defineProperty(self, key, { configurable: false, writable: false, value: deny }); } catch {}
  }
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]));
  return value;
}

function loadRuntime() {
  if (!pyodidePromise) pyodidePromise = import('/browser-runtime/pyodide/pyodide.mjs')
    .then(({ loadPyodide }) => loadPyodide({ indexURL: `${self.location.origin}/browser-runtime/pyodide/` }))
    .then(pyodide => { disableNetwork(); return pyodide; });
  return pyodidePromise;
}

self.onmessage = async ({ data }) => {
  if (data?.type !== 'run') return;
  const { runId, code, examples } = data;
  try {
    postResult({ type: 'status', runId, message: 'Carregando Python e o LLM simulado…' });
    const pyodide = await loadRuntime();
    postResult({ type: 'status', runId, message: 'executing' });
    const source = `import json\n${code}\nif 'solve' not in globals() or not callable(solve):\n    raise NameError('Defina solve(pergunta, documentos, llm).')`;
    const namespace = pyodide.runPython('dict()');
    try {
      pyodide.runPython(source, { globals: namespace, locals: namespace });
      const results = [];
      for (const example of examples) {
        const input = JSON.parse(example.input);
        namespace.set('fake_response', input.fakeResponse);
        const pyInput = pyodide.toPy(input.question);
        const pyDocs = pyodide.toPy(input.documents);
        try {
          const result = namespace.get('solve')(pyInput, pyDocs, namespace.get('fake_response'));
          try {
            const actual = result?.toJs ? result.toJs({ dict_converter: Object.fromEntries }) : result;
            const expected = JSON.parse(example.expectedOutput);
            results.push({ id: example.id, passed: JSON.stringify(stable(actual)) === JSON.stringify(stable(expected)), output: JSON.stringify(actual) });
          } finally { result?.destroy?.(); }
        } finally { pyInput.destroy?.(); pyDocs.destroy?.(); }
      }
      postResult({ type: 'result', runId, results, output: results.map(result => `${result.passed ? '✓' : '✗'} ${result.id}: ${result.output}`).join('\n') });
    } finally { namespace.destroy(); }
  } catch (error) {
    postResult({ type: 'result', runId, error: String(error?.message ?? error), results: [] });
  }
};
