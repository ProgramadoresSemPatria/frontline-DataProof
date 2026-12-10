let pyodidePromise;
const safePost = self.postMessage.bind(self);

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

async function loadRuntime() {
  if (!pyodidePromise) {
    pyodidePromise = import('/browser-runtime/pyodide/pyodide.mjs').then(({ loadPyodide }) =>
      loadPyodide({ indexURL: `${self.location.origin}/browser-runtime/pyodide/` })
    ).then(async pyodide => {
      await pyodide.loadPackage('pandas');
      disableNetwork();
      return pyodide;
    });
  }
  return pyodidePromise;
}

self.onmessage = async ({ data }) => {
  if (data?.type !== 'run') return;
  const { runId, code, examples } = data;
  try {
    safePost({ type: 'status', runId, message: 'Carregando Python e pandas no navegador…' });
    const pyodide = await loadRuntime();
    safePost({ type: 'status', runId, message: 'executing' });
    const source = `import json\n${code}\nif 'solve' not in globals() or not callable(solve):\n    raise NameError('Defina a função solve(dados).')`;
    const namespace = pyodide.runPython('dict()');
    try {
      pyodide.runPython(source, { globals: namespace, locals: namespace });
      const results = [];
      for (const example of examples) {
        const input = JSON.parse(example.input);
        const pyInput = pyodide.toPy(input);
        try {
          const result = namespace.get('solve')(pyInput);
          try {
            const actual = result?.toJs ? result.toJs({ dict_converter: Object.fromEntries }) : result;
            results.push({ id: example.id, passed: JSON.stringify(stable(actual)) === JSON.stringify(stable(JSON.parse(example.expectedOutput))), output: JSON.stringify(actual) });
          } finally { result?.destroy?.(); }
        } finally { pyInput.destroy?.(); }
      }
      safePost({ type: 'result', runId, results, output: results.map(item => `${item.passed ? '✓' : '✗'} ${item.id}: ${item.output}`).join('\n') });
    } finally { namespace.destroy(); }
  } catch (error) {
    safePost({ type: 'result', runId, error: String(error?.message ?? error), results: [] });
  }
};
