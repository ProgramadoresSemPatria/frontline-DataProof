'use client';

import { useEffect, useRef, useState } from 'react';
import Editor, { loader, type BeforeMount } from '@monaco-editor/react';
import { Icon } from './landing/Icons';
import '@/styles/execucao.css';

loader.config({ paths: { vs: '/browser-runtime/monaco/vs' } });

// Tema escuro do editor alinhado aos tokens da interface (--bg, --raised, --brand). Só apresentação.
const EDITOR_THEME = 'dataproof-noir';
const defineEditorTheme: BeforeMount = (monaco) => {
  monaco.editor.defineTheme(EDITOR_THEME, {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '7f8b88', fontStyle: 'italic' },
      { token: 'keyword', foreground: '6ee7c8' },
      { token: 'string', foreground: 'f5b867' },
      { token: 'number', foreground: '7cc4f5' },
    ],
    colors: {
      'editor.background': '#0a0e0f',
      'editor.foreground': '#edf1f0',
      'editorGutter.background': '#0a0e0f',
      'editor.lineHighlightBackground': '#141b1c',
      'editor.lineHighlightBorder': '#00000000',
      'editorLineNumber.foreground': '#717d7a',
      'editorLineNumber.activeForeground': '#9aa6a3',
      'editorCursor.foreground': '#6ee7c8',
      'editor.selectionBackground': '#6ee7c840',
      'editor.inactiveSelectionBackground': '#6ee7c822',
      'editorIndentGuide.background1': '#ffffff12',
      'editorWidget.background': '#141b1c',
      'editorWidget.border': '#ffffff24',
      'scrollbarSlider.background': '#ffffff1f',
      'scrollbarSlider.hoverBackground': '#ffffff33',
      'focusBorder': '#00000000',
    },
  });
};

type Example = { id: string; description: string; input: string; expectedOutput: string };
type Language = 'python' | 'sql' | 'typescript' | 'ai-python';
type RunResult = { id: string; passed: boolean; output: string };
type WorkerMessage = { type: 'status' | 'result'; runId: string; message?: string; results?: RunResult[]; output?: string; error?: string };

const EXECUTION_TIMEOUT_MS = 10_000;
const RUNTIME_LOAD_TIMEOUT_MS = 90_000;

export function ExecutionEditor({
  questionId,
  attemptId,
  language,
  examples,
  value,
  disabled,
  onChange,
}: {
  questionId: string;
  attemptId: string;
  language: Language;
  examples: Example[];
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const workerRef = useRef<Worker | null>(null);
  const timers = useRef<{ runtime: ReturnType<typeof setTimeout> | null; loading: ReturnType<typeof setTimeout> | null }>({ runtime: null, loading: null });
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState('A execução acontece no navegador e não altera sua nota.');
  const [error, setError] = useState('');
  const [results, setResults] = useState<RunResult[] | null>(null);

  function recordExecution(statusValue: 'concluida' | 'erro' | 'tempo_limite' | 'interrompida', runResults: RunResult[] = []) {
    const evidence = JSON.stringify({ language, status: statusValue, passed: runResults.filter(result => result.passed).length, total: runResults.length });
    void fetch(`/tentativas/${attemptId}/eventos`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ events: [{ type: 'execucao_codigo', evidence }] }),
    }).catch(() => {});
  }

  useEffect(() => () => {
    if (timers.current.runtime) clearTimeout(timers.current.runtime);
    if (timers.current.loading) clearTimeout(timers.current.loading);
    workerRef.current?.terminate();
  }, []);

  function clearTimers() {
    if (timers.current.runtime) clearTimeout(timers.current.runtime);
    if (timers.current.loading) clearTimeout(timers.current.loading);
    timers.current = { runtime: null, loading: null };
  }

  function createWorker() {
    const workerPath = { python: 'python', sql: 'sql', typescript: 'typescript', 'ai-python': 'ai-python' }[language];
    const moduleWorker = language === 'python' || language === 'ai-python';
    const worker = new Worker(`/browser-runtime/workers/${workerPath}.worker.js`, moduleWorker ? { type: 'module', name: `exam-${questionId}` } : { name: `exam-${questionId}` });
    workerRef.current = worker;
    worker.onmessage = ({ data }: MessageEvent<WorkerMessage>) => {
      if (data.type === 'status') {
        if (data.message === 'executing') {
          if (timers.current.loading) clearTimeout(timers.current.loading);
          timers.current.loading = null;
          setStatus('Executando testes visíveis…');
          timers.current.runtime = setTimeout(() => {
            worker.terminate();
            workerRef.current = null;
            clearTimers();
            setRunning(false);
            setError('Tempo limite de 10 segundos atingido. A execução foi interrompida.');
            setStatus('Execução encerrada pelo limite de tempo.');
            recordExecution('tempo_limite');
          }, EXECUTION_TIMEOUT_MS);
        } else {
          setStatus(data.message ?? 'Carregando o ambiente local…');
        }
        return;
      }
      clearTimers();
      setRunning(false);
      setError(data.error ?? '');
      setResults(data.results ?? []);
      setStatus(data.error ? 'A execução terminou com erro.' : 'Execução concluída. Os testes visíveis não alteram a nota.');
      recordExecution(data.error ? 'erro' : 'concluida', data.results ?? []);
    };
    worker.onerror = (event) => {
      clearTimers();
      setRunning(false);
      setError(event.message || 'Não foi possível iniciar o ambiente de execução local.');
      setStatus('A execução terminou com erro.');
      recordExecution('erro');
      worker.terminate();
      workerRef.current = null;
    };
    return worker;
  }

  function run() {
    if (disabled || running || !value.trim()) return;
    setRunning(true);
    setError('');
    setResults(null);
    setStatus(language === 'python' || language === 'ai-python' ? 'Carregando Python no navegador…' : language === 'sql' ? 'Carregando SQLite no navegador…' : 'Preparando TypeScript no navegador…');
    const worker = workerRef.current ?? createWorker();
    const runId = crypto.randomUUID();
    timers.current.loading = setTimeout(() => {
      worker.terminate();
      workerRef.current = null;
      clearTimers();
      setRunning(false);
      setError('O ambiente demorou mais de 90 segundos para carregar. Verifique a conexão e tente novamente.');
      setStatus('Carregamento interrompido.');
    }, RUNTIME_LOAD_TIMEOUT_MS);
    worker.postMessage({ type: 'run', runId, code: value, examples });
  }

  function stop() {
    workerRef.current?.terminate();
    workerRef.current = null;
    clearTimers();
    setRunning(false);
    setError('Execução interrompida.');
    setStatus('Execução interrompida pelo candidato.');
    recordExecution('interrompida');
  }

  return (
    <section className="execution-panel ex-run" aria-label={`Execução de código da questão ${questionId}`}>
      <div className="row execution-toolbar">
        <button type="button" onClick={run} disabled={disabled || running || !value.trim()}><Icon name="terminal" className="ex-ic" />Executar</button>
        <button type="button" className="ghost" onClick={stop} disabled={!running}><Icon name="x" className="ex-ic" />Parar execução</button>
        <span className="small muted ex-run-status" role="status" aria-live="polite">{status}</span>
      </div>
      {error && <pre className="execution-error" role="alert">{error}</pre>}
      {results && <div className="execution-results" aria-label="Resultados dos testes visíveis">
        <p className="small"><b>Testes visíveis:</b> {results.filter(result => result.passed).length} de {results.length} passaram. Isso é apenas um retorno para desenvolvimento, não uma nota.</p>
        <pre>{results.map(result => `${result.passed ? '✓' : '✗'} ${result.id}\n${result.output}`).join('\n')}</pre>
      </div>}
      <div className="code-editor" data-testid={`editor-${questionId}`} data-language={language}>
        <Editor
          height="260px"
          language={language}
          theme={EDITOR_THEME}
          beforeMount={defineEditorTheme}
          value={value}
          onChange={next => onChange(next ?? '')}
          loading="Carregando editor local…"
          wrapperProps={{ 'aria-label': `Código da questão ${questionId}` }}
          options={{
            ariaLabel: `Código da questão ${questionId}`,
            readOnly: disabled,
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            wordWrap: 'on',
            fontSize: 14,
            automaticLayout: true,
            tabSize: 4,
            lineNumbers: 'on',
            suggestOnTriggerCharacters: false,
            quickSuggestions: false,
          }}
        />
      </div>
      <p className="small muted ex-run-hint">{language === 'python' ? 'Defina solve(dados) e retorne uma lista de dicionários. O código pode usar pandas.' : language === 'sql' ? 'Escreva uma consulta SQL para a tabela clean_orders.' : language === 'typescript' ? 'Defina handle(request) e retorne um objeto com status e body. O teste usa requisições simuladas.' : 'Defina solve(pergunta, documentos, llm). O LLM é simulado com respostas fixas e não usa rede.'}</p>
    </section>
  );
}
