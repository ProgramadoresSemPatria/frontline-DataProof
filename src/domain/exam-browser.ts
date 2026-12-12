/**
 * Regras puras de integração entre o site DataProof e os clientes de exame:
 * - Aplicativo principal: DataProof Exam (protocolo `dataproof://` e `QuitUrl = {origem}/sair-prova`).
 * - Contingência (Plano B): Safe Exam Browser oficial (`seb://` / `sebs://` apontando para `/dataproof.seb`).
 */

export const DATAPROOF_PROTOCOL_SCHEME = 'dataproof';
export const EXAM_QUIT_PATH = '/sair-prova';
export const SEB_CONFIG_PATH = '/dataproof.seb';
export const OFFICIAL_SEB_DOWNLOAD_URL = 'https://safeexambrowser.org/download_en.html';
export const DEFAULT_DATAPROOF_EXAM_DOWNLOAD_URL =
  'https://github.com/ProgramadoresSemPatria/frontline-DataProof/releases';

/** Mesmo padrão validado por `DataProofProtocol.ExamIdPattern` no executável C#. */
const ATTEMPT_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

function parseSafeHttpOrigin(siteOrigin: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(siteOrigin);
  } catch {
    throw new Error(`Origem HTTP inválida: '${siteOrigin}'.`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Esquema não permitido para origem do exame: '${parsed.protocol}'.`);
  }
  if (parsed.username || parsed.password) {
    throw new Error('Credenciais embutidas na URL da origem não são permitidas.');
  }
  return parsed;
}

/**
 * Gera o link do protocolo customizado que abre o DataProof Exam direto no desafio da tentativa.
 * No cliente Windows, `dataproof://prova/<id>/desafio` resolve para `{origem}/tentativas/<id>/desafio`.
 */
export function dataproofLaunchUrl(attemptId: string): string {
  const normalized = attemptId.trim();
  if (!ATTEMPT_ID_PATTERN.test(normalized)) {
    throw new Error(`Identificador de tentativa inválido para protocolo dataproof://: '${attemptId}'.`);
  }
  return `${DATAPROOF_PROTOCOL_SCHEME}://prova/${normalized}/desafio`;
}

/**
 * Gera o link `sebs://` (HTTPS) ou `seb://` (HTTP) para abrir o Safe Exam Browser oficial
 * já apontando para `/dataproof.seb` (Plano B).
 */
export function sebLaunchUrl(siteOrigin: string): string {
  const site = parseSafeHttpOrigin(siteOrigin);
  const scheme = site.protocol === 'https:' ? 'sebs' : 'seb';
  return `${scheme}://${site.host}${SEB_CONFIG_PATH}`;
}

/**
 * Constrói a URL absoluta de saída controlada (`{origem}/sair-prova`) monitorada por `QuitUrl`
 * tanto no DataProof Exam quanto no `.seb` do Plano B.
 */
export function examQuitUrl(siteOrigin: string): string {
  const site = parseSafeHttpOrigin(siteOrigin);
  return new URL(EXAM_QUIT_PATH, site.origin).toString();
}

/**
 * Identifica se o `User-Agent` pertence ao DataProof Exam ou ao Safe Exam Browser oficial
 * (ambos anexam `SEB/<versão>` em `ConfigurationResponsibility.InitializeUserAgent`).
 * Uso estritamente informativo na interface — a autorização real fica no servidor (C7).
 */
export function isExamBrowserUserAgent(userAgent: string | null | undefined): boolean {
  return /\bSEB\//.test(userAgent ?? '');
}
