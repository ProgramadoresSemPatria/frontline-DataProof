#!/usr/bin/env node
/**
 * Validação automatizada da tarefa E5 — Lista de Programas Proibidos + Paridade com Plano B.
 *
 * Verifica:
 * 1. Cobertura obrigatória das 3 categorias (acesso remoto, câmeras virtuais/gravação e apps de IA com sobreposição)
 *    em SafeExamBrowser.Configuration/ConfigurationData/DataProofBlacklist.cs e DataValues.cs.
 * 2. Ausência de duplicatas em DataProofBlacklist.cs.
 * 3. Paridade 1:1 entre DataProofBlacklist.cs e config/dataproof-plano-b-local.seb (prohibitedProcesses).
 * 4. Política de bloqueio imediato sem bypass em SafeExamBrowser.Client/Operations/ApplicationsOperation.cs
 *    (sem prompt YesNo, sem TryTerminate no startup, mantendo monitor.Start() após sucesso).
 * 5. Presença das chaves MessageBox_ProhibitedApplicationsDetected* em TextKey.cs e em todos os XMLs de i18n.
 * 6. Registro dos novos arquivos .cs nos respectivos .csproj.
 *
 * Uso:
 *   node .\scripts\verify-prohibited-apps-e5.mjs
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function readRepoFile(relativePath) {
  return fs.readFileSync(path.join(REPO_ROOT, relativePath), 'utf8');
}

function extractCSharpStringArray(source, arrayName) {
  const regex = new RegExp(`${arrayName}\\s*=\\s*\\{([\\s\\S]*?)\\};`);
  const match = source.match(regex);
  assert.ok(match, `Array '${arrayName}' não encontrado em DataProofBlacklist.cs`);
  return [...match[1].matchAll(/"([^"]+)"/g)].map(m => m[1]);
}

function extractSebProhibitedExecutables(plistXml) {
  const blockMatch = plistXml.match(/<key>prohibitedProcesses<\/key>\s*<array>([\s\S]*?)<\/array>/);
  assert.ok(blockMatch, 'Seção <key>prohibitedProcesses</key> não encontrada no .seb do Plano B');
  return [...blockMatch[1].matchAll(/<key>executable<\/key>\s*<string>([^<]+)<\/string>/g)].map(m => m[1]);
}

function run() {
  console.log('=== E5: Validação Automatizada — Programas Proibidos + Paridade Plano B ===\n');

  const blacklistSource = readRepoFile('SafeExamBrowser.Configuration/ConfigurationData/DataProofBlacklist.cs');
  const dataValuesSource = readRepoFile('SafeExamBrowser.Configuration/ConfigurationData/DataValues.cs');
  const planBSeb = readRepoFile('config/dataproof-plano-b-local.seb');
  const appsOpSource = readRepoFile('SafeExamBrowser.Client/Operations/ApplicationsOperation.cs');
  const textKeySource = readRepoFile('SafeExamBrowser.I18n.Contracts/TextKey.cs');

  // 1. Categorias obrigatórias
  const remote = extractCSharpStringArray(blacklistSource, 'RemoteAccessExecutables');
  const cameras = extractCSharpStringArray(blacklistSource, 'VirtualCameraAndRecordingExecutables');
  const aiApps = extractCSharpStringArray(blacklistSource, 'AiOverlayAndAssistantExecutables');

  const requiredRemote = [
    'AnyDesk.exe', 'TeamViewer.exe', 'TeamViewer_Desktop.exe', 'TeamViewer_Service.exe',
    'rustdesk.exe', 'parsecd.exe', 'remoting_host.exe', 'quickassist.exe',
    'UltraViewer_Desktop.exe', 'UltraViewer_Service.exe', 'supremo.exe', 'vncviewer.exe', 'mstsc.exe',
  ];
  const requiredCameras = [
    'obs32.exe', 'obs64.exe', 'ManyCam.exe', 'SnapCamera.exe', 'SplitCam.exe',
    'CamoStudio.exe', 'XSplit.VCam.exe', 'NVIDIA Broadcast.exe', 'DroidCamApp.exe', 'IriunWebcam.exe',
  ];
  const requiredAi = [
    'Cluely.exe', 'InterviewCoder.exe', 'ChatGPT.exe', 'Claude.exe', 'Copilot.exe', 'Perplexity.exe',
  ];

  const remoteLower = new Set(remote.map(x => x.toLowerCase()));
  const camerasLower = new Set(cameras.map(x => x.toLowerCase()));
  const aiLower = new Set(aiApps.map(x => x.toLowerCase()));

  for (const exe of requiredRemote) {
    assert.ok(remoteLower.has(exe.toLowerCase()), `Acesso remoto ausente: ${exe}`);
  }
  for (const exe of requiredCameras) {
    assert.ok(camerasLower.has(exe.toLowerCase()), `Câmera virtual ausente: ${exe}`);
  }
  for (const exe of requiredAi) {
    assert.ok(aiLower.has(exe.toLowerCase()), `App de IA ausente: ${exe}`);
  }

  assert.ok(
    dataValuesSource.includes('DataProofBlacklist.AddMissingEntries(settings.Applications.Blacklist);'),
    'DataValues.cs não invoca DataProofBlacklist.AddMissingEntries',
  );
  console.log(`[OK] 1. Categorias obrigatórias cobertas (remoto=${remote.length}, câmeras=${cameras.length}, IA=${aiApps.length}).`);

  // 2. Sem duplicatas em DataProofBlacklist.cs
  const combined = [...remote, ...cameras, ...aiApps];
  const combinedLower = new Set(combined.map(x => x.toLowerCase()));
  assert.equal(combinedLower.size, combined.length, 'Há executáveis duplicados em DataProofBlacklist.cs');
  console.log(`[OK] 2. Sem duplicatas em DataProofBlacklist.cs (${combined.length} entradas únicas).`);

  // 3. Paridade 1:1 com o .seb do Plano B
  const sebProhibited = extractSebProhibitedExecutables(planBSeb);
  const sebSet = new Set(sebProhibited.map(x => x.toLowerCase()));
  assert.equal(sebSet.size, combinedLower.size, `Quantidade divergente entre DataProofBlacklist (${combinedLower.size}) e .seb (${sebSet.size})`);
  for (const exe of combined) {
    assert.ok(sebSet.has(exe.toLowerCase()), `Executável '${exe}' ausente em config/dataproof-plano-b-local.seb`);
  }
  console.log(`[OK] 3. Paridade 1:1 confirmada entre DataProofBlacklist.cs e config/dataproof-plano-b-local.seb (${sebProhibited.length} processos).`);

  // 4. Política de bloqueio imediato em ApplicationsOperation.cs
  assert.ok(appsOpSource.includes('BlockStartupForProhibitedApplications'), 'BlockStartupForProhibitedApplications não encontrado');
  assert.ok(appsOpSource.includes('MessageBoxAction.Ok'), 'MessageBoxAction.Ok não encontrado no bloqueio');
  assert.ok(appsOpSource.includes('MessageBoxIcon.Error'), 'MessageBoxIcon.Error não encontrado no bloqueio');
  assert.ok(appsOpSource.includes('return OperationResult.Aborted;'), 'Retorno OperationResult.Aborted não encontrado no bloqueio');
  assert.ok(appsOpSource.includes('monitor.Start();'), 'monitor.Start() deve ser preservado para monitoramento contínuo');
  assert.ok(!appsOpSource.includes('MessageBoxAction.YesNo'), 'Prompt YesNo de auto-encerramento não deve existir no startup');
  assert.ok(!appsOpSource.includes('monitor.TryTerminate'), 'monitor.TryTerminate não deve ser chamado no startup');
  console.log('[OK] 4. ApplicationsOperation.cs aplica bloqueio imediato sem bypass e preserva monitor.Start().');

  // 5. Chaves de i18n em TextKey.cs e todos os XMLs
  assert.ok(textKeySource.includes('MessageBox_ProhibitedApplicationsDetected,'), 'TextKey MessageBox_ProhibitedApplicationsDetected ausente');
  assert.ok(textKeySource.includes('MessageBox_ProhibitedApplicationsDetectedTitle,'), 'TextKey MessageBox_ProhibitedApplicationsDetectedTitle ausente');

  const i18nDir = path.join(REPO_ROOT, 'SafeExamBrowser.I18n', 'Data');
  const xmlFiles = fs.readdirSync(i18nDir).filter(f => f.endsWith('.xml'));
  assert.ok(xmlFiles.length > 0, 'Nenhum arquivo XML encontrado em SafeExamBrowser.I18n/Data');
  for (const file of xmlFiles) {
    const xml = fs.readFileSync(path.join(i18nDir, file), 'utf8');
    assert.ok(xml.includes('key="MessageBox_ProhibitedApplicationsDetected"'), `Chave ausente em ${file}`);
    assert.ok(xml.includes('key="MessageBox_ProhibitedApplicationsDetectedTitle"'), `Chave de título ausente em ${file}`);
  }
  console.log(`[OK] 5. Chaves i18n presentes em TextKey.cs e em todos os ${xmlFiles.length} arquivos XML.`);

  // 6. Registro nos .csproj
  const configCsproj = readRepoFile('SafeExamBrowser.Configuration/SafeExamBrowser.Configuration.csproj');
  const configTestsCsproj = readRepoFile('SafeExamBrowser.Configuration.UnitTests/SafeExamBrowser.Configuration.UnitTests.csproj');
  assert.ok(configCsproj.includes('ConfigurationData\\DataProofBlacklist.cs'), 'DataProofBlacklist.cs não registrado em SafeExamBrowser.Configuration.csproj');
  assert.ok(configTestsCsproj.includes('ConfigurationData\\DataValuesBlacklistTests.cs'), 'DataValuesBlacklistTests.cs não registrado em SafeExamBrowser.Configuration.UnitTests.csproj');
  console.log('[OK] 6. Novos arquivos C# registrados corretamente nos .csproj.');

  console.log('\nTodas as verificações automatizadas da tarefa E5 passaram com sucesso!');
}

run();
