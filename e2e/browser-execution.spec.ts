import { expect, test } from '@playwright/test';

type WorkerResult = { type: string; runId: string; results?: { id: string; passed: boolean }[]; error?: string };

async function executeInWorker(page: import('@playwright/test').Page, language: 'python' | 'sql', runId: string, code: string, examples: object[]) {
  return page.evaluate(({ language, runId, code, examples }) => new Promise<WorkerResult>((resolve, reject) => {
    const worker = new Worker(`/browser-runtime/workers/${language}.worker.js`, language === 'python' ? { type: 'module' } : undefined);
    const timeout = setTimeout(() => { worker.terminate(); reject(new Error('Worker não respondeu dentro de 90 segundos.')); }, 90_000);
    worker.onmessage = ({ data }: MessageEvent<WorkerResult>) => {
      if (data.type !== 'result') return;
      clearTimeout(timeout);
      worker.terminate();
      resolve(data);
    };
    worker.onerror = event => { clearTimeout(timeout); worker.terminate(); reject(new Error(event.message)); };
    worker.postMessage({ type: 'run', runId, code, examples });
  }), { language, runId, code, examples });
}

test('workers locais executam Python e SQL, mostram resultado e bloqueiam rede', async ({ page }) => {
  test.setTimeout(120_000);
  const externalRequests: string[] = [];
  page.on('request', request => {
    if (!request.url().startsWith('http://127.0.0.1:3100/')) externalRequests.push(request.url());
  });
  await page.goto('/');

  const python = await executeInWorker(page, 'python', 'python-correct', 'def solve(dados):\n    return dados', [
    { id: 'empty', input: '[]', expectedOutput: '[]' },
    { id: 'objects', input: '[{"value":1}]', expectedOutput: '[{"value":1}]' },
  ]);
  expect(python.error).toBeUndefined();
  expect(python.results?.every(result => result.passed)).toBe(true);

  const network = await executeInWorker(page, 'python', 'python-no-network', "def solve(dados):\n    import js\n    js.fetch('https://example.invalid')\n    return dados", [
    { id: 'network-denied', input: '[]', expectedOutput: '[]' },
  ]);
  expect(network.error).toContain('não permite acesso à rede');
  expect(externalRequests).toEqual([]);

  const sql = await executeInWorker(page, 'sql', 'sql-correct', 'SELECT order_date AS date, store_id, SUM(total_cents) AS revenue_cents, COUNT(*) AS orders FROM clean_orders GROUP BY order_date, store_id ORDER BY date, store_id;', [
    { id: 'empty', input: 'clean_orders(order_date DATE, store_id TEXT, total_cents INTEGER) = []', expectedOutput: '[]' },
    { id: 'grouped', input: 'clean_orders = [(2026-03-01,S01,250),(2026-03-01,S01,375),(2026-03-01,S02,100)]', expectedOutput: '[(2026-03-01,S01,625,2),(2026-03-01,S02,100,1)]' },
  ]);
  expect(sql.error).toBeUndefined();
  expect(sql.results?.every(result => result.passed)).toBe(true);
});
