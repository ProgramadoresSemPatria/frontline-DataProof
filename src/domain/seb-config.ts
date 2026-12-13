import { createHash } from 'node:crypto';
import { EXAM_QUIT_PATH } from './exam-browser';

/**
 * Gerador determinístico do arquivo `.seb` (XML plist não criptografado) do Plano B,
 * espelhando 1:1 `dataproof-exam/scripts/Generate-DataProofSeb.ps1`, `DataValues.cs`
 * e a blacklist de 73 processos proibidos de `DataProofBlacklist.cs` (E5).
 */
type PlistValue =
  | string
  | number
  | boolean
  | Uint8Array
  | PlistValue[]
  | { [key: string]: PlistValue };

export type SebConfigOptions = {
  /** URL pública do site (ex.: `http://localhost:3000/` ou `https://demo.dataproof.app/`). */
  siteUrl: string;
  /** Origens adicionais permitidas no filtro de navegação do SEB. */
  allowedOrigins?: readonly string[];
  /** Senha de saída em texto (convertida para SHA-256 hex; nunca serializada em texto puro). */
  quitPassword?: string;
  /** Hash SHA-256 (64 hex) pré-calculado da senha de saída. */
  quitPasswordHash?: string;
  /** Salt criptográfico em Base64 (`examKeySalt`) para alinhar a Config Key a uma chave rotacionada. */
  examKeySaltBase64?: string;
};

/** 27 executáveis de acesso remoto (E5 — `DataProofBlacklist.RemoteAccessExecutables`). */
export const REMOTE_ACCESS_EXECUTABLES = [
  'AnyDesk.exe',
  'mstsc.exe',
  'parsec.exe',
  'parsecd.exe',
  'pservice.exe',
  'quickassist.exe',
  'remote_assistance_host.exe',
  'remoting_host.exe',
  'remoting_native_messaging_host.exe',
  'rustdesk.exe',
  'supremo.exe',
  'supremohelper.exe',
  'supremoservice.exe',
  'TeamViewer.exe',
  'TeamViewer_Desktop.exe',
  'TeamViewer_Service.exe',
  'tv_w32.exe',
  'tv_x64.exe',
  'tvnserver.exe',
  'tvnviewer.exe',
  'UltraViewer.exe',
  'UltraViewer_Desktop.exe',
  'UltraViewer_Service.exe',
  'vncserver.exe',
  'vncserverui.exe',
  'vncviewer.exe',
  'winvnc.exe',
] as const;

/** 18 executáveis de câmeras virtuais e captura/gravação de tela (E5 — `DataProofBlacklist.VirtualCameraAndRecordingExecutables`). */
export const VIRTUAL_CAMERA_AND_RECORDING_EXECUTABLES = [
  'Bandicam.exe',
  'bdcam.exe',
  'CamoStudio.exe',
  'DroidCamApp.exe',
  'EpocCamService.exe',
  'IriunWebcam.exe',
  'iVCam.exe',
  'ManyCam.exe',
  'NVIDIA Broadcast.exe',
  'obs32.exe',
  'obs64.exe',
  'ShareX.exe',
  'SnapCamera.exe',
  'SplitCam.exe',
  'Streamlabs Desktop.exe',
  'Streamlabs OBS.exe',
  'XSplit.Broadcaster.exe',
  'XSplit.VCam.exe',
] as const;

/** 28 executáveis de assistentes de IA e sobreposições desktop (E5 — `DataProofBlacklist.AiOverlayAndAssistantExecutables`). */
export const AI_OVERLAY_AND_ASSISTANT_EXECUTABLES = [
  'ChatGPT.exe',
  'Claude.exe',
  'Cluely.exe',
  'Copilot.exe',
  'Cursor.exe',
  'DeepSeek.exe',
  'FinalRoundAI.exe',
  'Gemini.exe',
  'Grok.exe',
  'Interview Coder.exe',
  'InterviewCoder.exe',
  'InterviewCopilot.exe',
  'Jan.exe',
  'LM Studio.exe',
  'LockedInAI.exe',
  'ollama app.exe',
  'ollama.exe',
  'ParakeetAI.exe',
  'Perplexity.exe',
  'Pieces.exe',
  'PiecesOS.exe',
  'Poe.exe',
  'Raycast.exe',
  'Screenpipe.exe',
  'Ultracode.exe',
  'WhisprFlow.exe',
  'Windsurf.exe',
  'Wispr Flow.exe',
] as const;

/** Lista consolidada dos 73 processos proibidos da E5. */
export const PROHIBITED_EXECUTABLE_NAMES = [
  ...REMOTE_ACCESS_EXECUTABLES,
  ...VIRTUAL_CAMERA_AND_RECORDING_EXECUTABLES,
  ...AI_OVERLAY_AND_ASSISTANT_EXECUTABLES,
] as const;

const URL_FILTER_ALLOW = 1;
const SEB_PURPOSE_START_EXAM = 0;
const SEB_OS_WIN = 1;
const BROWSER_VIEW_MODE_FULLSCREEN = 1;
const SHA256_HEX_PATTERN = /^[0-9a-fA-F]{64}$/;
const ALPHANUMERIC_HOST_PATTERN = /^[a-zA-Z0-9]+$/;

function parseHttpUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`StartUrl inválida: '${rawUrl}'.`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`StartUrl exige protocolo http:// ou https://: '${rawUrl}'.`);
  }
  if (parsed.username || parsed.password) {
    throw new Error('StartUrl não pode conter credenciais embutidas.');
  }
  return parsed;
}

function effectivePort(url: URL): number {
  if (url.port) return Number.parseInt(url.port, 10);
  return url.protocol === 'https:' ? 443 : 80;
}

/** Equivalente a `DataProofProtocol.ToExactSimplifiedFilterExpression(Uri)` no C#. */
export function toExactSimplifiedFilterExpression(origin: URL): string {
  const host = ALPHANUMERIC_HOST_PATTERN.test(origin.hostname) ? origin.hostname : `.${origin.hostname}`;
  return `${origin.protocol}//${host}:${effectivePort(origin)}`;
}

function collectAllowedOrigins(startUri: URL, extraOrigins: readonly string[] = []): URL[] {
  const candidates: string[] = [];
  const isLocalDefault =
    (startUri.hostname === 'localhost' || startUri.hostname === '127.0.0.1') &&
    effectivePort(startUri) === 3000 &&
    startUri.protocol === 'http:';

  if (isLocalDefault) {
    candidates.push('http://localhost:3000', 'http://127.0.0.1:3000');
  }
  candidates.push(startUri.origin);

  for (const extra of extraOrigins) {
    if (extra.trim()) candidates.push(extra.trim());
  }

  const origins: URL[] = [];
  for (const candidate of candidates) {
    let parsed: URL;
    try {
      parsed = new URL(candidate);
    } catch {
      continue;
    }
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || parsed.username || parsed.password) {
      continue;
    }
    const normalized = new URL(parsed.origin);
    const exists = origins.some(
      existing =>
        existing.protocol.toLowerCase() === normalized.protocol.toLowerCase() &&
        existing.hostname.toLowerCase() === normalized.hostname.toLowerCase() &&
        effectivePort(existing) === effectivePort(normalized),
    );
    if (!exists) origins.push(normalized);
  }
  return origins;
}

function buildSebSettingsRecord({
  siteUrl,
  allowedOrigins,
  quitPassword,
  quitPasswordHash,
  examKeySaltBase64,
}: SebConfigOptions): Record<string, PlistValue> {
  const startUri = parseHttpUrl(siteUrl);
  const normalizedStartUrl = startUri.toString();
  const quitUrl = new URL(EXAM_QUIT_PATH, startUri.origin).toString();
  const origins = collectAllowedOrigins(startUri, allowedOrigins);

  const filterRules = origins.map(origin => ({
    action: URL_FILTER_ALLOW,
    active: true,
    expression: toExactSimplifiedFilterExpression(origin),
    regex: false,
  }));

  const prohibitedProcesses = PROHIBITED_EXECUTABLE_NAMES.map(executable => ({
    active: true,
    executable,
    originalName: executable,
    os: SEB_OS_WIN,
    strongKill: false,
  }));

  const settings: Record<string, PlistValue> = {
    allowAudioCapture: true,
    allowBrowsingBackForward: false,
    allowDeveloperConsole: false,
    allowDictation: false,
    allowDisplayMirroring: false,
    allowDownloads: true,
    allowDownUploads: true,
    allowedDisplaysIgnoreFailure: false,
    allowedDisplaysMaxNumber: 1,
    allowPreferencesWindow: false,
    allowPrint: false,
    allowQuit: true,
    allowScreenSharing: false,
    allowSiri: false,
    allowSpellCheck: false,
    allowUploads: true,
    allowVideoCapture: true,
    allowVirtualMachine: false,
    browserViewMode: BROWSER_VIEW_MODE_FULLSCREEN,
    browserWindowAllowAddressBar: false,
    browserWindowAllowReload: true,
    createNewDesktop: true,
    downloadAndOpenSebConfig: false,
    enableAltEsc: false,
    enableAltF4: false,
    enableAltTab: false,
    enableBrowserWindowToolbar: false,
    enableCtrlEsc: false,
    enableF12: false,
    enablePrintScreen: false,
    enableRightMouse: false,
    enableStartMenu: false,
    examSessionClearCookiesOnEnd: true,
    examSessionClearCookiesOnStart: true,
    examSessionReconfigureAllow: false,
    prohibitedProcesses,
    quitURL: quitUrl,
    quitURLConfirm: true,
    removeBrowserProfile: true,
    sebConfigPurpose: SEB_PURPOSE_START_EXAM,
    sebServiceIgnore: true,
    sendBrowserExamKey: true,
    showReloadWarning: true,
    startURL: normalizedStartUrl,
    URLFilterEnable: true,
    URLFilterEnableContentFilter: false,
    URLFilterRules: filterRules,
  };

  if (quitPasswordHash?.trim()) {
    const trimmed = quitPasswordHash.trim();
    if (!SHA256_HEX_PATTERN.test(trimmed)) {
      throw new Error('quitPasswordHash inválido: esperado hash SHA-256 hexadecimal de 64 caracteres.');
    }
    settings.hashedQuitPassword = trimmed.toLowerCase();
  } else if (quitPassword) {
    settings.hashedQuitPassword = sha256Hex(quitPassword);
  }

  if (examKeySaltBase64?.trim()) {
    const saltBuffer = Buffer.from(examKeySaltBase64.trim(), 'base64');
    if (saltBuffer.length === 0) {
      throw new Error('examKeySaltBase64 inválido: decodificação Base64 vazia.');
    }
    settings.examKeySalt = new Uint8Array(saltBuffer);
  }

  return settings;
}

export function buildSebConfig(options: SebConfigOptions): string {
  return toPlist(buildSebSettingsRecord(options));
}

/**
 * Calcula a `ConfigurationKey` (SHA-256 hex minúsculo sobre SEB-JSON ordenado por `InvariantCulture`),
 * usando exatamente o algoritmo de `SafeExamBrowser.Configuration/ConfigurationData/DataProcessor.cs`.
 */
export function calculateSebConfigKey(options: SebConfigOptions): string {
  const settings = buildSebSettingsRecord(options);
  const sebJson = serializeSebJson(settings);
  return sha256Hex(sebJson);
}

const sha256Hex = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

const escapeXml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Ordenação idêntica a `StringComparer.InvariantCulture` do .NET para chaves ASCII do plist SEB. */
export function compareInvariantCulture(a: string, b: string): number {
  const lowerA = a.toLowerCase();
  const lowerB = b.toLowerCase();
  if (lowerA < lowerB) return -1;
  if (lowerA > lowerB) return 1;
  if (a < b) return 1;
  if (a > b) return -1;
  return 0;
}

function plistValue(value: PlistValue, indent: string): string {
  if (typeof value === 'boolean') return `${indent}<${value} />`;
  if (typeof value === 'number') return `${indent}<integer>${value}</integer>`;
  if (typeof value === 'string') return `${indent}<string>${escapeXml(value)}</string>`;
  if (value instanceof Uint8Array) return `${indent}<data>${Buffer.from(value).toString('base64')}</data>`;
  if (Array.isArray(value)) {
    return [`${indent}<array>`, ...value.map(v => plistValue(v, `${indent}  `)), `${indent}</array>`].join('\n');
  }
  const orderedKeys = Object.keys(value).sort(compareInvariantCulture);
  const entries = orderedKeys.flatMap(key => [
    `${indent}  <key>${escapeXml(key)}</key>`,
    plistValue(value[key], `${indent}  `),
  ]);
  return [`${indent}<dict>`, ...entries, `${indent}</dict>`].join('\n');
}

function toPlist(settings: Record<string, PlistValue>): string {
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple Computer//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    plistValue(settings, ''),
    '</plist>',
    '',
  ].join('\n');
}

export function serializeSebJson(value: PlistValue): string {
  if (value instanceof Uint8Array) {
    return `"${Buffer.from(value).toString('base64')}"`;
  }
  if (Array.isArray(value)) {
    return `[${value.map(serializeSebJson).join(',')}]`;
  }
  if (typeof value === 'object' && value !== null) {
    const orderedKeys = Object.keys(value).sort(compareInvariantCulture);
    const parts: string[] = [];
    for (const key of orderedKeys) {
      if (key.toLowerCase() === 'originatorversion') continue;
      const entry = value[key];
      if (
        typeof entry === 'object' &&
        entry !== null &&
        !Array.isArray(entry) &&
        !(entry instanceof Uint8Array) &&
        Object.keys(entry).length === 0
      ) {
        continue;
      }
      parts.push(`"${key}":${serializeSebJson(entry)}`);
    }
    return `{${parts.join(',')}}`;
  }
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return String(value);
  return `"${value}"`;
}
