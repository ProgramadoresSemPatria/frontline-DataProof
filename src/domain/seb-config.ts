import { createHash } from 'node:crypto';

/**
 * Arquivo de configuração do Safe Exam Browser (.seb) em XML plist, sem criptografia.
 * Chaves conforme a documentação do SEB; confira abrindo o arquivo no editor de configuração
 * da versão instalada (chaves desconhecidas são ignoradas pelo SEB).
 */
type PlistValue = string | number | boolean | PlistValue[] | { [key: string]: PlistValue };

export type SebConfigOptions = {
  /** URL pública do site, ex.: https://dataproof.exemplo.com */
  siteUrl: string;
  /** Sem senha, o candidato consegue sair do SEB com confirmação. */
  quitPassword?: string;
};

const URL_FILTER_ALLOW = 1;
const SEB_PURPOSE_START_EXAM = 0;

export function buildSebConfig({ siteUrl, quitPassword }: SebConfigOptions): string {
  const site = new URL(siteUrl);
  const settings: Record<string, PlistValue> = {
    sebConfigPurpose: SEB_PURPOSE_START_EXAM,
    startURL: new URL('/entrar', site).toString(),
    sendBrowserExamKey: true,

    allowQuit: true,
    ...(quitPassword ? { hashedQuitPassword: sha256Hex(quitPassword) } : {}),

    URLFilterEnable: true,
    URLFilterEnableContentFilter: false,
    URLFilterRules: [
      { active: true, regex: false, expression: `${site.host}/*`, action: URL_FILTER_ALLOW },
      // Link "instale o SEB" da tela de bloqueio.
      { active: true, regex: false, expression: 'safeexambrowser.org/*', action: URL_FILTER_ALLOW },
    ],

    // Câmera e microfone: detecção de rosto e entrevista em áudio.
    allowAudioCapture: true,
    allowVideoCapture: true,
    // Lote para baixar e saídas para enviar.
    allowDownUploads: true,

    browserWindowAllowReload: true,
    enableRightMouse: false,
    enablePrintScreen: false,
    allowSpellCheck: false,
    allowDictation: false,
    allowSiri: false,
    allowVirtualMachine: false,
    allowDisplayMirroring: false,
    allowedDisplaysMaxNumber: 1,
    allowPreferencesWindow: false,
  };
  return toPlist(settings);
}

const sha256Hex = (text: string) => createHash('sha256').update(text).digest('hex');

const escapeXml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function plistValue(value: PlistValue, indent: string): string {
  if (typeof value === 'boolean') return `${indent}<${value}/>`;
  if (typeof value === 'number') return `${indent}<integer>${value}</integer>`;
  if (typeof value === 'string') return `${indent}<string>${escapeXml(value)}</string>`;
  if (Array.isArray(value)) {
    return [`${indent}<array>`, ...value.map(v => plistValue(v, `${indent}  `)), `${indent}</array>`].join('\n');
  }
  const entries = Object.entries(value).flatMap(([key, v]) => [
    `${indent}  <key>${escapeXml(key)}</key>`,
    plistValue(v, `${indent}  `),
  ]);
  return [`${indent}<dict>`, ...entries, `${indent}</dict>`].join('\n');
}

function toPlist(settings: Record<string, PlistValue>): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    plistValue(settings, ''),
    '</plist>',
    '',
  ].join('\n');
}
