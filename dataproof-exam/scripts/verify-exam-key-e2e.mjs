#!/usr/bin/env node
/**
 * Validação ponta a ponta (E2E) da tarefa E4 — Chave do Exame (DataProof Exam ↔ Frente C / C7).
 *
 * O script verifica:
 * 1. Paridade entre a chave padrão em DataProofProtocol.cs e a Config Key calculada a partir
 *    do arquivo XML plist do Plano B (config/dataproof-plano-b-local.seb).
 * 2. Vetores de teste reais do contrato C7 (fragmento, trailing slash, query string, HTTPS/proxy).
 * 3. Servidor HTTP local replicando exatamente a validação C7 (X-SafeExamBrowser-ConfigKeyHash):
 *    - Navegador comum / curl sem header ou com header adulterado -> 403 Forbidden (bloqueio).
 *    - DataProof Exam (main frame, query string, fetch/XHR, POST Server Action) -> 200 OK.
 *    - SEB oficial com .seb do Plano B (inclusive chave rotacionada com -RotateKey) -> 200 OK.
 *
 * Uso:
 *   node .\scripts\verify-exam-key-e2e.mjs
 *   node .\scripts\verify-exam-key-e2e.mjs --serve   (mantém servidor local em http://localhost:3456)
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const SEB_CONFIG_KEY_HEADER = 'x-safeexambrowser-configkeyhash';

// --- Algoritmo exato do servidor (C7) — idêntico a src/domain/seb.ts ---
function sebConfigKeyHash(url, configKey) {
  const urlWithoutFragment = url.split('#')[0];
  return createHash('sha256').update(urlWithoutFragment + configKey, 'utf8').digest('hex');
}

function sameHex(a, b) {
  return a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

function isValidSebRequest(fullUrl, headerHash, configKeys) {
  if (!headerHash) return false;
  const received = headerHash.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(received)) return false;
  return configKeys.some(key => sameHex(sebConfigKeyHash(fullUrl, key.trim().toLowerCase()), received));
}

// --- Parser XML plist mínimo + serializador JSON SEB (fiel a XmlParser.cs + Json.cs) ---
function unescapeXml(text) {
  return text
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&');
}

function parsePlistXml(xml) {
  const tokens = [];
  const tagRegex = /<\/?([a-zA-Z0-9_-]+)(?:\s[^>]*)?\/?>|([^<]+)/g;
  const bodyStart = xml.indexOf('<plist');
  assert.ok(bodyStart >= 0, 'Tag raiz <plist> não encontrada no .seb');
  const slice = xml.slice(bodyStart);

  let match;
  while ((match = tagRegex.exec(slice)) !== null) {
    if (match[1]) {
      const raw = match[0];
      const name = match[1];
      if (raw.startsWith('</')) {
        tokens.push({ type: 'close', name });
      } else if (raw.endsWith('/>')) {
        tokens.push({ type: 'self', name });
      } else {
        tokens.push({ type: 'open', name });
      }
    } else if (match[2] && match[2].trim() !== '') {
      tokens.push({ type: 'text', value: unescapeXml(match[2]) });
    }
  }

  let index = 0;
  function next() {
    return tokens[index++];
  }
  function peek() {
    return tokens[index];
  }

  function parseValue() {
    const tok = next();
    assert.ok(tok, 'Fim inesperado do XML plist');

    if (tok.type === 'self') {
      if (tok.name === 'true') return true;
      if (tok.name === 'false') return false;
      if (tok.name === 'string') return null;
      if (tok.name === 'dict') return {};
      if (tok.name === 'array') return [];
      throw new Error(`Elemento self-closing não suportado: <${tok.name} />`);
    }

    assert.equal(tok.type, 'open', `Esperada tag de abertura, obtido: ${JSON.stringify(tok)}`);

    if (tok.name === 'dict') {
      const dict = {};
      while (peek() && !(peek().type === 'close' && peek().name === 'dict')) {
        const keyOpen = next();
        assert.equal(keyOpen.type, 'open');
        assert.equal(keyOpen.name, 'key');
        let keyName = '';
        if (peek() && peek().type === 'text') {
          keyName = next().value;
        }
        const keyClose = next();
        assert.equal(keyClose.type, 'close');
        assert.equal(keyClose.name, 'key');
        dict[keyName] = parseValue();
      }
      const close = next();
      assert.equal(close.type, 'close');
      assert.equal(close.name, 'dict');
      return dict;
    }

    if (tok.name === 'array') {
      const list = [];
      while (peek() && !(peek().type === 'close' && peek().name === 'array')) {
        list.push(parseValue());
      }
      const close = next();
      assert.equal(close.type, 'close');
      assert.equal(close.name, 'array');
      return list;
    }

    let text = '';
    if (peek() && peek().type === 'text') {
      text = next().value;
    }
    const close = next();
    assert.equal(close.type, 'close');
    assert.equal(close.name, tok.name);

    switch (tok.name) {
      case 'string':
        return text;
      case 'integer':
        return Number.parseInt(text, 10);
      case 'real':
        return Number.parseFloat(text);
      case 'data':
        return Buffer.from(text.replace(/\s+/g, ''), 'base64');
      case 'true':
        return true;
      case 'false':
        return false;
      default:
        throw new Error(`Tipo plist não suportado: <${tok.name}>`);
    }
  }

  const plistOpen = next();
  assert.equal(plistOpen.name, 'plist');
  return parseValue();
}

function compareInvariantCulture(a, b) {
  const lowerA = a.toLowerCase();
  const lowerB = b.toLowerCase();
  if (lowerA < lowerB) return -1;
  if (lowerA > lowerB) return 1;
  if (a < b) return 1;
  if (a > b) return -1;
  return 0;
}

function serializeSebJson(value) {
  if (Buffer.isBuffer(value)) {
    return `"${value.toString('base64')}"`;
  }
  if (Array.isArray(value)) {
    return `[${value.map(serializeSebJson).join(',')}]`;
  }
  if (value !== null && typeof value === 'object') {
    const orderedKeys = Object.keys(value).sort(compareInvariantCulture);
    const parts = [];
    for (const key of orderedKeys) {
      if (key.toLowerCase() === 'originatorversion') continue;
      const v = value[key];
      if (v !== null && typeof v === 'object' && !Array.isArray(v) && !Buffer.isBuffer(v) && Object.keys(v).length === 0) {
        continue;
      }
      parts.push(`"${key}":${serializeSebJson(v)}`);
    }
    return `{${parts.join(',')}}`;
  }
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') return `"${value}"`;
  return '""';
}

function calculateSebConfigKeyFromPlistFile(sebFilePath) {
  const xml = fs.readFileSync(sebFilePath, 'utf8');
  const parsed = parsePlistXml(xml);
  const json = serializeSebJson(parsed);
  return createHash('sha256').update(json, 'utf8').digest('hex');
}

function extractDefaultDevKeyFromCSharp() {
  const csPath = path.join(REPO_ROOT, 'SafeExamBrowser.Configuration.Contracts', 'DataProofProtocol.cs');
  const cs = fs.readFileSync(csPath, 'utf8');
  const match = cs.match(/DEFAULT_DEV_CONFIGURATION_KEY\s*=\s*"([0-9a-f]{64})"/);
  assert.ok(match, 'Constante DEFAULT_DEV_CONFIGURATION_KEY não encontrada em DataProofProtocol.cs');
  return match[1];
}

function buildPublicOrigin(req, defaultPort) {
  const forwardedProto = req.headers['x-forwarded-proto']?.toString().split(',')[0].trim();
  const forwardedHost = req.headers['x-forwarded-host']?.toString().split(',')[0].trim();
  const proto = forwardedProto || 'http';
  const host = forwardedHost || req.headers.host || `localhost:${defaultPort}`;
  return `${proto}://${host}`;
}

function createC7VerificationServer(getExpectedKeys) {
  return http.createServer((req, res) => {
    const port = res.socket.localPort;
    const origin = buildPublicOrigin(req, port);
    const fullUrl = `${origin}${req.url}`;
    const headerHash = req.headers[SEB_CONFIG_KEY_HEADER]?.toString() ?? null;
    const keys = getExpectedKeys();
    const valid = isValidSebRequest(fullUrl, headerHash, keys);

    if (!valid) {
      const wantsHtml = (req.headers.accept ?? '').includes('text/html');
      res.statusCode = 403;
      if (wantsHtml) {
        res.setHeader('content-type', 'text/html; charset=utf-8');
        res.end(`<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><title>Acesso bloqueado — DataProof Exam</title></head>
<body style="font-family:system-ui,sans-serif;max-width:640px;margin:64px auto;padding:24px;">
  <h1>Acesso recusado (403)</h1>
  <p>Esta prova só pode ser aberta pelo aplicativo <strong>DataProof Exam</strong> (ou pelo Safe Exam Browser configurado pelo Plano B).</p>
  <p>Header obrigatório ausente ou inválido: <code>X-SafeExamBrowser-ConfigKeyHash</code>.</p>
</body>
</html>`);
      } else {
        res.setHeader('content-type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({
          ok: false,
          error: 'Abra a prova no DataProof Exam',
          expectedHeader: 'X-SafeExamBrowser-ConfigKeyHash',
          urlEvaluated: fullUrl,
        }));
      }
      return;
    }

    res.statusCode = 200;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({
      ok: true,
      message: 'Acesso liberado — DataProof Exam verificado (C7)',
      method: req.method,
      urlEvaluated: fullUrl,
    }));
  });
}

async function runE2E() {
  console.log('=== E4: Validação Ponta a Ponta da Chave do Exame (Fork ↔ Plano B ↔ C7) ===\n');

  // 1. Paridade entre DataProofProtocol.cs e config/dataproof-plano-b-local.seb
  const forkDevKey = extractDefaultDevKeyFromCSharp();
  const planBSebPath = path.join(REPO_ROOT, 'config', 'dataproof-plano-b-local.seb');
  const planBKey = calculateSebConfigKeyFromPlistFile(planBSebPath);

  assert.equal(planBKey, forkDevKey, 'Divergência entre DEFAULT_DEV_CONFIGURATION_KEY e config/dataproof-plano-b-local.seb');
  console.log(`[OK] 1. Paridade Fork ↔ Plano B (.seb local): ${forkDevKey}`);

  // 2. Vetores de teste reais do contrato C7
  const vectors = [
    ['http://localhost:3000/', 'ef0fb5beeb314c73188e7a2aaf51eafe322c7aa4837df2c7cacbe0ec5b4eb2b1'],
    ['http://localhost:3000/tentativas/demo-01/desafio', '69cc8c9354ea338b50298becf01e5429a60682d194b2cc172b6da3076df5332b'],
    ['http://localhost:3000/tentativas/demo-01/desafio#secao-2', '69cc8c9354ea338b50298becf01e5429a60682d194b2cc172b6da3076df5332b'],
    ['http://localhost:3000/tentativas/demo-01/desafio/', 'e6b9cf5964b6b4a6b39f574f0b943b23fddaff0db57da34783b98ddb026586bc'],
    ['http://localhost:3000/tentativas/demo-01/desafio?etapa=2&modo=prova', 'dd624f82400728e542c18a40a2faedb0348b6c21325e78afecee970db9f1e440'],
    ['https://demo.dataproof.app/tentativas/demo-01/desafio', '059f0a9eff43702618a1e1b92526b3bc8d5a74ec696635821f7fc607d4630828'],
    ['https://demo.dataproof.app/tentativas/demo-01/desafio/lote', 'c928b85a2918fa4691e4417d3c96608f429d8999112260f628eba9bc6d0faecf'],
  ];

  for (const [url, expectedHash] of vectors) {
    assert.equal(sebConfigKeyHash(url, forkDevKey), expectedHash, `Vetor divergente para ${url}`);
  }
  console.log(`[OK] 2. Todos os ${vectors.length} vetores de hash do contrato C7 conferem.`);

  // 3. Geração rotacionada de .seb (demo/prod) via Generate-DataProofSeb.ps1 e verificação independente em Node.js
  const tempSebPath = path.join(os.tmpdir(), `dataproof-e4-rotated-${Date.now()}.seb`);
  let rotatedKey;
  try {
    const psOut = execFileSync(
      'powershell',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        path.join(REPO_ROOT, 'scripts', 'Generate-DataProofSeb.ps1'),
        '-StartUrl',
        'https://demo.dataproof.app/',
        '-QuitPassword',
        'senha-teste-efemera',
        '-RotateKey',
        '-OutFile',
        tempSebPath,
        '-JsonOutput',
      ],
      { encoding: 'utf8' },
    );
    const parsedPs = JSON.parse(psOut);
    rotatedKey = parsedPs.configurationKey;
    const nodeRotatedKey = calculateSebConfigKeyFromPlistFile(tempSebPath);
    assert.equal(nodeRotatedKey, rotatedKey, 'Divergência entre PowerShell/.NET e Node.js para .seb com -RotateKey');
    assert.notEqual(rotatedKey, forkDevKey, 'Chave rotacionada deve ser distinta da chave de dev local');
    console.log(`[OK] 3. Geração rotacionada (.seb demo/prod com examKeySalt 256-bit): ${rotatedKey}`);
  } finally {
    if (fs.existsSync(tempSebPath)) {
      fs.unlinkSync(tempSebPath);
    }
  }

  // 4. Testes HTTP reais contra servidor C7 local
  let activeKeys = [forkDevKey];
  const server = createC7VerificationServer(() => activeKeys);

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseOrigin = `http://127.0.0.1:${port}`;

  try {
    // 4a. Navegador comum / curl sem header -> 403
    const browserGet = await fetch(`${baseOrigin}/tentativas/demo-01/desafio`, {
      headers: { Accept: 'text/html' },
    });
    assert.equal(browserGet.status, 403);
    const blockedHtml = await browserGet.text();
    assert.match(blockedHtml, /Acesso recusado \(403\)/);
    console.log('[OK] 4a. Navegador comum (sem header) em GET /desafio -> 403 Forbidden (tela de bloqueio).');

    // 4b. fetch/POST sem header -> 403
    const browserPost = await fetch(`${baseOrigin}/tentativas/demo-01/desafio`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acao: 'enviar_resposta' }),
    });
    assert.equal(browserPost.status, 403);
    console.log('[OK] 4b. curl/fetch sem header em POST (Server Action) -> 403 Forbidden.');

    // 4c. Header adulterado / chave errada / replay de outra URL / mismatch de trailing slash -> 403
    const tamperedHash = '0'.repeat(64);
    const wrongUrlHash = sebConfigKeyHash(`${baseOrigin}/tentativas/outro-id/desafio`, forkDevKey);
    const trailingSlashHash = sebConfigKeyHash(`${baseOrigin}/tentativas/demo-01/desafio/`, forkDevKey);

    for (const [label, badHash] of [
      ['hash inválido', tamperedHash],
      ['replay de outra rota', wrongUrlHash],
      ['divergência de trailing slash', trailingSlashHash],
    ]) {
      const res = await fetch(`${baseOrigin}/tentativas/demo-01/desafio`, {
        headers: { 'X-SafeExamBrowser-ConfigKeyHash': badHash },
      });
      assert.equal(res.status, 403, `Esperado 403 para ${label}`);
    }
    console.log('[OK] 4c. Ataques (hash adulterado, replay de outra URL, trailing slash) -> 403 Forbidden.');

    // 4d. DataProof Exam / Plano B: Main frame, query string, POST Server Action, download de lote -> 200
    const allowedCalls = [
      { method: 'GET', path: '/tentativas/demo-01/desafio', label: 'GET main frame' },
      { method: 'GET', path: '/tentativas/demo-01/desafio?etapa=2&modo=prova', label: 'GET com query string' },
      { method: 'POST', path: '/tentativas/demo-01/desafio', label: 'POST fetch/XHR/Server Action' },
      { method: 'GET', path: '/tentativas/demo-01/desafio/lote', label: 'GET sub-rota /lote' },
    ];

    for (const call of allowedCalls) {
      const fullUrl = `${baseOrigin}${call.path}`;
      const headerHash = sebConfigKeyHash(fullUrl, forkDevKey);
      const res = await fetch(fullUrl, {
        method: call.method,
        headers: {
          'X-SafeExamBrowser-ConfigKeyHash': headerHash,
          ...(call.method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(call.method === 'POST' ? { body: JSON.stringify({ ok: true }) } : {}),
      });
      assert.equal(res.status, 200, `Esperado 200 para ${call.label}`);
      const json = await res.json();
      assert.equal(json.ok, true);
    }
    console.log('[OK] 4d. DataProof Exam e Plano B (GET main frame, query string, POST Server Action, /lote) -> 200 OK.');

    // 4e. Simulação atrás de proxy reverso HTTPS (x-forwarded-proto + x-forwarded-host)
    const httpsTargetUrl = 'https://demo.dataproof.app/tentativas/demo-01/desafio';
    const proxyRes = await fetch(`${baseOrigin}/tentativas/demo-01/desafio`, {
      headers: {
        'X-Forwarded-Proto': 'https',
        'X-Forwarded-Host': 'demo.dataproof.app',
        'X-SafeExamBrowser-ConfigKeyHash': sebConfigKeyHash(httpsTargetUrl, forkDevKey),
      },
    });
    assert.equal(proxyRes.status, 200);
    console.log('[OK] 4e. Validação atrás de proxy reverso HTTPS (x-forwarded-proto/host) -> 200 OK.');

    // 4f. Rotação de chave: servidor passa a aceitar apenas a chave rotacionada
    activeKeys = [rotatedKey];
    const targetUrl = `${baseOrigin}/tentativas/demo-01/desafio`;

    const oldKeyRes = await fetch(targetUrl, {
      headers: { 'X-SafeExamBrowser-ConfigKeyHash': sebConfigKeyHash(targetUrl, forkDevKey) },
    });
    assert.equal(oldKeyRes.status, 403);

    const newKeyRes = await fetch(targetUrl, {
      headers: { 'X-SafeExamBrowser-ConfigKeyHash': sebConfigKeyHash(targetUrl, rotatedKey) },
    });
    assert.equal(newKeyRes.status, 200);
    console.log('[OK] 4f. Rotação de chave: chave dev recusada (403) e chave rotacionada aceita (200).');

    console.log('\nTodos os testes E2E da tarefa E4 passaram com sucesso!');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

async function runServeMode() {
  const key = (process.env.SEB_CONFIG_KEYS || extractDefaultDevKeyFromCSharp())
    .split(',')
    .map(k => k.trim().toLowerCase())
    .filter(Boolean);
  const port = Number(process.env.PORT || 3456);
  const server = createC7VerificationServer(() => key);

  server.listen(port, '127.0.0.1', () => {
    const sampleUrl = `http://localhost:${port}/tentativas/demo-01/desafio`;
    const sampleHash = sebConfigKeyHash(sampleUrl, key[0]);
    console.log(`Servidor de verificação C7 rodando em http://localhost:${port}`);
    console.log(`Chave(s) aceita(s): ${key.join(', ')}`);
    console.log(`Teste recusado (navegador/curl): curl -i "${sampleUrl}"`);
    console.log(`Teste aceito (DataProof Exam)  : curl -i -H "X-SafeExamBrowser-ConfigKeyHash: ${sampleHash}" "${sampleUrl}"`);
  });
}

if (process.argv.includes('--serve')) {
  runServeMode();
} else {
  runE2E().catch(err => {
    console.error('FALHA na validação E2E:', err);
    process.exit(1);
  });
}
