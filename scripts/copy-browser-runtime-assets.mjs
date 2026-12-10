import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, cpSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const output = 'public/browser-runtime';
const pyodideSource = 'node_modules/pyodide';
const pyodideOutput = join(output, 'pyodide');
const sqlOutput = join(output, 'sql.js');
const monacoOutput = join(output, 'monaco', 'vs');
const workerOutput = join(output, 'workers');
const typescriptOutput = join(output, 'typescript');
const pyodideVersion = JSON.parse(readFileSync(join(pyodideSource, 'package.json'), 'utf8')).version;
const packageBaseUrl = `https://cdn.jsdelivr.net/pyodide/v${pyodideVersion}/full/`;
const lock = JSON.parse(readFileSync(join(pyodideSource, 'pyodide-lock.json'), 'utf8'));

for (const directory of [pyodideOutput, sqlOutput, monacoOutput, workerOutput, typescriptOutput]) mkdirSync(directory, { recursive: true });
for (const file of ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']) {
  copyFileSync(join(pyodideSource, file), join(pyodideOutput, file));
}
copyFileSync('node_modules/sql.js/dist/sql-wasm.js', join(sqlOutput, 'sql-wasm.js'));
copyFileSync('node_modules/sql.js/dist/sql-wasm.wasm', join(sqlOutput, 'sql-wasm.wasm'));
cpSync('node_modules/monaco-editor/min/vs', monacoOutput, { recursive: true });
for (const file of ['python.worker.js', 'sql.worker.js', 'typescript.worker.js', 'ai-python.worker.js']) copyFileSync(join('src/workers', file), join(workerOutput, file));
copyFileSync('node_modules/typescript/lib/typescript.js', join(typescriptOutput, 'typescript.js'));

const required = new Set();
function collect(name) {
  if (required.has(name)) return;
  const entry = lock.packages[name];
  if (!entry) throw new Error(`Pacote ${name} não existe no pyodide-lock.json.`);
  required.add(name);
  for (const dependency of entry.depends) collect(dependency);
}
collect('pandas');

for (const name of required) {
  const { file_name: fileName, sha256 } = lock.packages[name];
  const destination = join(pyodideOutput, fileName);
  if (!existsSync(destination)) {
    const response = await fetch(new URL(fileName, packageBaseUrl));
    if (!response.ok) throw new Error(`Não foi possível baixar ${fileName}: HTTP ${response.status}.`);
    const data = Buffer.from(await response.arrayBuffer());
    const actualHash = createHash('sha256').update(data).digest('hex');
    if (actualHash !== sha256) throw new Error(`Hash SHA-256 inválido para ${fileName}.`);
    writeFileSync(destination, data);
  }
  const actualHash = createHash('sha256').update(readFileSync(destination)).digest('hex');
  if (actualHash !== sha256) throw new Error(`Hash SHA-256 inválido para ${fileName}.`);
}

console.log(`Runtimes locais prontos (${required.size} pacotes pandas validados por SHA-256).`);
