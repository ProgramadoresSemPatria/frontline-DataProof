#!/usr/bin/env node
/**
 * Auditoria final automatizada da tarefa E6 — Conformidade MPL 2.0, higiene de segredos e regressões E2–E5.
 *
 * Verifica:
 * 1. Licença MPL 2.0 íntegra (LICENSE.txt) e aviso de fork/créditos no README.md.
 * 2. Créditos do Safe Exam Browser (ETH Zürich, IT Services) + MPL 2.0 preservados nas telas
 *    AboutWindow (Desktop e Mobile) e em todos os arquivos XML de i18n.
 * 3. Cabeçalho MPL 2.0 presente em TODOS os arquivos .cs modificados ou adicionados desde `master`.
 * 4. Ausência de segredos, arquivos .env, certificados novos ou arquivos .seb de demo/produção rastreados no git.
 * 5. Políticas críticas de lockdown e protocolo em DataValues.cs (AllowedDisplays = 1, KioskMode,
 *    AllowWindowCapture = false, SendConfigurationKey = true, SendBrowserExamKey = false,
 *    blacklist E5 e QuitPasswordHash não hardcoded).
 * 6. Presença dos entregáveis operacionais da E6 (runbook, deploy script, workflow CI, Plano B local).
 * 7. Execução integrada das suítes automatizadas de E4 (verify-exam-key-e2e.mjs) e E5 (verify-prohibited-apps-e5.mjs).
 * 8. Árvore git limpa (falha se houver alterações pendentes, salvo se --allow-dirty for passado).
 *
 * Uso:
 *   node .\scripts\verify-e6-compliance.mjs
 *   node .\scripts\verify-e6-compliance.mjs --allow-dirty
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const ALLOW_DIRTY = process.argv.includes('--allow-dirty');

function git(args) {
  return execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
}

function readRepoFile(relativePath) {
  return fs.readFileSync(path.join(REPO_ROOT, relativePath), 'utf8');
}

function resolveBaseRef() {
  for (const candidate of ['master', 'origin/master']) {
    try {
      git(['rev-parse', '--verify', candidate]);
      return candidate;
    } catch {
      // tenta próximo candidato
    }
  }
  return null;
}

function run() {
  console.log('=== E6: Auditoria Final de Conformidade MPL 2.0, Segurança e Regressões ===\n');

  // 1. LICENSE.txt e README.md
  const license = readRepoFile('LICENSE.txt');
  assert.match(license, /Mozilla Public License Version 2\.0/i, 'LICENSE.txt não contém o texto da MPL 2.0');

  const readme = readRepoFile('README.md');
  assert.match(readme, /DataProof Exam/i, 'README.md deve identificar DataProof Exam');
  assert.match(readme, /Safe Exam Browser/i, 'README.md deve dar crédito explícito ao Safe Exam Browser');
  assert.match(readme, /ETH Z[üu]rich/i, 'README.md deve manter crédito à ETH Zürich');
  assert.match(readme, /MPL 2\.0|Mozilla Public License/i, 'README.md deve declarar licença MPL 2.0');
  assert.match(readme, /LICENSE\.txt/, 'README.md deve apontar para LICENSE.txt');
  console.log('[OK] 1. LICENSE.txt (MPL 2.0) e README.md com créditos do fork verificados.');

  // 2. Créditos em AboutWindow (Desktop e Mobile) e i18n
  for (const aboutPath of [
    'SafeExamBrowser.UserInterface.Desktop/Windows/AboutWindow.xaml',
    'SafeExamBrowser.UserInterface.Mobile/Windows/AboutWindow.xaml',
  ]) {
    const xaml = readRepoFile(aboutPath);
    assert.match(xaml, /Safe Exam Browser/, `${aboutPath} sem crédito ao Safe Exam Browser`);
    assert.match(xaml, /ETH Zürich, IT Services/, `${aboutPath} sem crédito à ETH Zürich, IT Services`);
    assert.match(xaml, /Mozilla Public License, version 2\.0 \(MPL 2\.0\)/, `${aboutPath} sem referência à MPL 2.0`);
  }

  const i18nDir = path.join(REPO_ROOT, 'SafeExamBrowser.I18n', 'Data');
  const xmlFiles = fs.readdirSync(i18nDir).filter(f => f.endsWith('.xml'));
  assert.ok(xmlFiles.length > 0, 'Nenhum arquivo de idioma encontrado em SafeExamBrowser.I18n/Data');
  for (const file of xmlFiles) {
    const xml = fs.readFileSync(path.join(i18nDir, file), 'utf8');
    const licenseEntry = xml.match(/<Entry key="AboutWindow_LicenseInfo">([\s\S]*?)<\/Entry>/);
    assert.ok(licenseEntry, `Chave AboutWindow_LicenseInfo ausente em ${file}`);
    assert.match(licenseEntry[1], /DataProof Exam/, `Identificação DataProof Exam ausente em AboutWindow_LicenseInfo (${file})`);
    assert.match(licenseEntry[1], /Safe Exam Browser/, `Crédito Safe Exam Browser ausente em AboutWindow_LicenseInfo (${file})`);
    assert.match(licenseEntry[1], /Mozilla/i, `Referência Mozilla ausente em AboutWindow_LicenseInfo (${file})`);
    assert.match(licenseEntry[1], /2\.0/, `Versão 2.0 da licença MPL ausente em AboutWindow_LicenseInfo (${file})`);
  }
  console.log(`[OK] 2. Créditos SEB + ETH Zürich + MPL 2.0 preservados em AboutWindow (Desktop/Mobile) e em ${xmlFiles.length} arquivos i18n.`);

  // 3. Cabeçalho MPL 2.0 em todos os arquivos .cs modificados/adicionados desde master
  const baseRef = resolveBaseRef();
  if (baseRef) {
    const changedFiles = git(['diff', '--name-only', `${baseRef}...HEAD`])
      .split(/\r?\n/)
      .filter(Boolean);
    const untrackedFiles = git(['ls-files', '--others', '--exclude-standard'])
      .split(/\r?\n/)
      .filter(Boolean);
    const allChanged = [...new Set([...changedFiles, ...untrackedFiles])];
    const changedCs = allChanged.filter(f => f.endsWith('.cs') && fs.existsSync(path.join(REPO_ROOT, f)));

    assert.ok(changedCs.length > 0, 'Nenhum arquivo .cs modificado detectado em relação à base');
    let assemblyInfoCount = 0;
    let sourceCsCount = 0;
    for (const csFile of changedCs) {
      const content = readRepoFile(csFile);
      if (csFile.endsWith('Properties/AssemblyInfo.cs')) {
        assemblyInfoCount += 1;
        assert.match(
          content,
          /AssemblyCopyright\("[^"]*ETH Z[üu]rich[^"]*"\)/,
          `AssemblyInfo.cs sem preservação de copyright da ETH Zürich: ${csFile}`,
        );
      } else {
        sourceCsCount += 1;
        const head = content.slice(0, 600);
        assert.match(
          head,
          /Mozilla Public[\s\S]*?http:\/\/mozilla\.org\/MPL\/2\.0\//i,
          `Arquivo C# sem cabeçalho MPL 2.0: ${csFile}`,
        );
      }
    }
    console.log(`[OK] 3. Cabeçalho MPL 2.0 confirmado em ${sourceCsCount} arquivos .cs de código/teste e copyright ETH Zürich preservado em ${assemblyInfoCount} arquivos AssemblyInfo.cs (desde '${baseRef}').`);
  } else {
    console.log('[AVISO] 3. Ref base master não localizada no clone raso; verificação de diff .cs pulada.');
  }

  // 4. Higiene de segredos e arquivos proibidos no controle de versão
  const trackedFiles = git(['ls-files']).split(/\r?\n/).filter(Boolean);
  const forbiddenFilePatterns = [
    /(^|\/)\.env($|\.)/i,
    /^seb\//i,
    /^config\/.*-(demo|prod)\.seb$/i,
    /^config\/.*\.secret\.seb$/i,
    /\.(pem|key|p12)$/i,
  ];
  for (const file of trackedFiles) {
    for (const pattern of forbiddenFilePatterns) {
      assert.ok(!pattern.test(file), `Arquivo sensível ou proibido rastreado no git: ${file}`);
    }
  }

  // Varre arquivos alterados/adicionados (exceto scripts/testes que possam conter strings de padrão) por padrões reais de segredos
  const secretPatterns = [
    { name: 'Chave privada PEM', regex: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
    { name: 'URI MongoDB com credencial', regex: /mongodb(\+srv)?:\/\/[^/\s:@]+:[^/\s@]+@/i },
    { name: 'Chave API OpenAI/Anthropic/Google', regex: /\b(sk-[A-Za-z0-9_-]{24,}|AIza[0-9A-Za-z_-]{35})\b/ },
    { name: 'Token GitHub', regex: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/ },
  ];
  const filesToScan = baseRef
    ? [...new Set([...git(['diff', '--name-only', `${baseRef}...HEAD`]).split(/\r?\n/), ...git(['ls-files', '--others', '--exclude-standard']).split(/\r?\n/)])].filter(Boolean)
    : trackedFiles;

  for (const file of filesToScan) {
    if (file === 'scripts/verify-e6-compliance.mjs') continue;
    const fullPath = path.join(REPO_ROOT, file);
    if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) continue;
    if (/\.(ico|png|bmp|dll|exe|bin|pfx|snk|rtf)$/i.test(file)) continue;
    const content = fs.readFileSync(fullPath, 'utf8');
    for (const { name, regex } of secretPatterns) {
      assert.ok(!regex.test(content), `Possível segredo (${name}) encontrado em ${file}`);
    }
  }
  console.log('[OK] 4. Nenhum segredo, arquivo .env ou .seb de demo/produção rastreado no repositório.');

  // 5. Políticas críticas em DataValues.cs
  const dataValues = readRepoFile('SafeExamBrowser.Configuration/ConfigurationData/DataValues.cs');
  const requiredSettings = [
    'settings.Display.AllowedDisplays = 1;',
    'settings.Security.KioskMode = KioskMode.CreateNewDesktop;',
    'settings.Security.AllowWindowCapture = false;',
    'settings.Browser.SendConfigurationKey = true;',
    'settings.Browser.SendBrowserExamKey = false;',
    'settings.Browser.ConfigurationKey = DataProofProtocol.GetConfigurationKey();',
    'settings.Security.QuitPasswordHash = DataProofProtocol.GetQuitPasswordHash();',
    'DataProofBlacklist.AddMissingEntries(settings.Applications.Blacklist);',
  ];
  for (const snippet of requiredSettings) {
    assert.ok(dataValues.includes(snippet), `Configuração obrigatória ausente em DataValues.cs: ${snippet}`);
  }
  console.log('[OK] 5. Políticas de lockdown, AllowedDisplays = 1, chave C7 e blacklist verificadas em DataValues.cs.');

  // 6. Entregáveis operacionais da E6
  const requiredDeliverables = [
    'docs/protocolo-dataproof.md',
    'docs/contrato-chave-exame-c7.md',
    'docs/gate-plano-b-dia5.md',
    'docs/validacao-demo-e6.md',
    'scripts/Register-DataProofProtocol.ps1',
    'scripts/Generate-DataProofSeb.ps1',
    'scripts/Deploy-DataProofDemo.ps1',
    'scripts/verify-exam-key-e2e.mjs',
    'scripts/verify-prohibited-apps-e5.mjs',
    'config/dataproof-plano-b-local.seb',
    '.github/workflows/build-dataproof-exam.yml',
  ];
  for (const file of requiredDeliverables) {
    assert.ok(fs.existsSync(path.join(REPO_ROOT, file)), `Entregável obrigatório ausente: ${file}`);
  }
  console.log(`[OK] 6. Todos os ${requiredDeliverables.length} entregáveis de documentação, scripts, Plano B e CI presentes.`);

  // 7. Regressão E4 + E5
  console.log('\n--- Executando verificação E4 (verify-exam-key-e2e.mjs) ---');
  execFileSync(process.execPath, [path.join(REPO_ROOT, 'scripts', 'verify-exam-key-e2e.mjs')], {
    cwd: REPO_ROOT,
    stdio: 'inherit',
  });

  console.log('\n--- Executando verificação E5 (verify-prohibited-apps-e5.mjs) ---');
  execFileSync(process.execPath, [path.join(REPO_ROOT, 'scripts', 'verify-prohibited-apps-e5.mjs')], {
    cwd: REPO_ROOT,
    stdio: 'inherit',
  });

  // 8. Árvore git limpa
  const porcelain = git(['status', '--porcelain']);
  if (porcelain.length > 0) {
    if (ALLOW_DIRTY) {
      console.log('\n[AVISO] 8. Árvore git possui alterações não commitadas (permitido via --allow-dirty).');
    } else {
      assert.fail(`Há alterações não commitadas na árvore git (todas as modificações MPL 2.0 devem estar commitadas):\n${porcelain}`);
    }
  } else {
    console.log('\n[OK] 8. Árvore git limpa: todas as modificações MPL 2.0 estão commitadas.');
  }

  console.log('\nAuditoria final E6 concluída com sucesso!');
}

run();
