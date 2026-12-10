let sqlPromise;

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]));
  return value;
}

function rowsFromInput(input) {
  const rows = [];
  const pattern = /\((\d{4}-\d{2}-\d{2})\s*,\s*([A-Za-z0-9_-]+)\s*,\s*(\d+)\)/g;
  for (const match of input.matchAll(pattern)) rows.push([match[1], match[2], Number(match[3])]);
  return rows;
}

function rowsFromExpected(expected) {
  const rows = [];
  const pattern = /\((\d{4}-\d{2}-\d{2})\s*,\s*([A-Za-z0-9_-]+)\s*,\s*(\d+)\s*,\s*(\d+)\)/g;
  for (const match of expected.matchAll(pattern)) rows.push([match[1], match[2], Number(match[3]), Number(match[4])]);
  return rows;
}

function loadRuntime() {
  if (!sqlPromise) {
    self.initSqlJs = undefined;
    importScripts('/browser-runtime/sql.js/sql-wasm.js');
    sqlPromise = self.initSqlJs({ locateFile: file => `/browser-runtime/sql.js/${file}` });
  }
  return sqlPromise;
}

self.onmessage = async ({ data }) => {
  if (data?.type !== 'run') return;
  const { runId, code, examples } = data;
  try {
    self.postMessage({ type: 'status', runId, message: 'executing' });
    const SQL = await loadRuntime();
    const results = [];
    for (const example of examples) {
      const db = new SQL.Database();
      try {
        db.run('CREATE TABLE clean_orders (order_date TEXT, store_id TEXT, total_cents INTEGER)');
        const insert = db.prepare('INSERT INTO clean_orders VALUES (?, ?, ?)');
        try { for (const row of rowsFromInput(example.input)) insert.run(row); }
        finally { insert.free(); }
        const actual = db.exec(code.trim());
        const columns = actual.flatMap(result => result.values);
        const expected = rowsFromExpected(example.expectedOutput);
        results.push({ id: example.id, passed: JSON.stringify(stable(columns)) === JSON.stringify(stable(expected)), output: JSON.stringify(columns) });
      } finally { db.close(); }
    }
    self.postMessage({ type: 'result', runId, results, output: results.map(item => `${item.passed ? '✓' : '✗'} ${item.id}: ${item.output}`).join('\n') });
  } catch (error) {
    self.postMessage({ type: 'result', runId, error: String(error?.message ?? error), results: [] });
  }
};
