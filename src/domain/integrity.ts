import { z } from 'zod';

/** Eventos de integridade enviados pelo navegador ou pelo app (ver docs/integrity.md). */
export const CLIENT_INTEGRITY_EVENT_TYPES = [
  'saiu_tela_cheia', 'trocou_aba', 'perdeu_foco', 'tentou_colar', 'segunda_sessao',
  'sem_rosto', 'dois_rostos', 'camera_indisponivel', 'sem_batimento', 'segundo_monitor',
  'fala_continua', 'microfone_indisponivel', 'execucao_codigo',
] as const;
/** Todos os eventos de integridade, incluindo sinais gerados exclusivamente no servidor. */
export const INTEGRITY_EVENT_TYPES = [
  ...CLIENT_INTEGRITY_EVENT_TYPES,
  'envio_similar',
] as const;
export type IntegrityEventType = (typeof INTEGRITY_EVENT_TYPES)[number];

/**
 * Só texto curto como evidência; imagens nunca passam por aqui. Sinais de servidor não são aceitos do cliente.
 * `execucao_codigo` existe só para ler tentativas antigas: a prova não tem mais editor de código.
 */
export const clientEventSchema = z.object({
  type: z.enum(CLIENT_INTEGRITY_EVENT_TYPES).exclude(['execucao_codigo']),
  durationMs: z.number().int().min(0).max(3_600_000).optional(),
  evidence: z.string().max(500).optional(),
});
export const clientEventsSchema = z.object({ events: z.array(clientEventSchema).min(1).max(50) });
export type ClientEvent = z.infer<typeof clientEventSchema>;

/**
 * Índice = 100 − soma das penalidades, inteiro entre 0 e 100.
 * Cada evento custa o seu peso. Sinais fracos (trocou_aba, perdeu_foco, saiu_tela_cheia)
 * somam +1 ponto a cada 10 s de duração, até no máximo 3× o peso por evento.
 * dois_rostos é sinal forte (25); sem_rosto médio (8); tentou_colar pequeno (3).
 * fala_continua (3) é fraco (voz também é ditado, leitura em voz alta); microfone_indisponivel (10).
 * camera_indisponivel (20) pesa mais que sem_rosto: negar a câmera não pode sair mais barato que ser flagrado.
 */
export const EVENT_WEIGHTS: Record<IntegrityEventType, number> = {
  saiu_tela_cheia: 3, trocou_aba: 3, perdeu_foco: 2, tentou_colar: 3, segunda_sessao: 15,
  sem_rosto: 8, dois_rostos: 25, camera_indisponivel: 20, sem_batimento: 5, segundo_monitor: 10,
  fala_continua: 3, microfone_indisponivel: 10, execucao_codigo: 0, envio_similar: 15,
};
const WEAK = new Set<IntegrityEventType>(['saiu_tela_cheia', 'trocou_aba', 'perdeu_foco']);

export function eventPenalty(e: { type: IntegrityEventType; durationMs?: number }): number {
  const w = EVENT_WEIGHTS[e.type];
  if (!WEAK.has(e.type)) return w;
  return Math.min(w + Math.floor((e.durationMs ?? 0) / 10_000), 3 * w);
}

export function integrityIndex(events: { type: IntegrityEventType; durationMs?: number }[]): number {
  const penalty = events.reduce((s, e) => s + eventPenalty(e), 0);
  return Math.max(0, Math.min(100, Math.round(100 - penalty)));
}

/** Versão do termo de consentimento LGPD; mudar o texto exige nova versão (e novo aceite). */
export const CONSENT_VERSION = 'lgpd-2026-12-v6';

/** Eventos e fotos de integridade são apagados pelo banco (índice TTL) após este prazo. */
export const RETENTION_DAYS = 90;

export const hasConsent = (consent: { version: string } | undefined) => consent?.version === CONSENT_VERSION;

/** Intervalo sem batimento (ms) se passou de SESSION_LIVE_MS; senão null. Vira um evento sem_batimento. */
export function heartbeatGap(prevSeenAt: Date | undefined, now: Date): number | null {
  if (!prevSeenAt) return null;
  const gap = now.getTime() - prevSeenAt.getTime();
  return gap > SESSION_LIVE_MS ? gap : null;
}

/** Uma sessão de prova é considerada viva se deu sinal (batimento) nos últimos 30 s. */
export const SESSION_LIVE_MS = 30_000;
export const isSessionLive = (seenAt: Date | undefined, now: Date) => !!seenAt && now.getTime() - seenAt.getTime() < SESSION_LIVE_MS;

/** O aluno só acessa o conteúdo da prova com termo aceito e sessão de prova viva (o modo prova não é só visual). */
export const isExamLive = (a: { consent?: { version: string }; examSession?: { seenAt: Date } }, now: Date) => hasConsent(a.consent) && isSessionLive(a.examSession?.seenAt, now);

/** Rótulos amigáveis dos eventos para as telas. */
export const EVENT_LABELS: Record<IntegrityEventType, string> = {
  saiu_tela_cheia: 'Saiu da tela cheia', trocou_aba: 'Trocou de aba', perdeu_foco: 'Perdeu o foco da janela',
  tentou_colar: 'Tentou colar', segunda_sessao: 'Prova aberta em outra aba', sem_rosto: 'Rosto não detectado',
  dois_rostos: 'Mais de um rosto', camera_indisponivel: 'Câmera indisponível', sem_batimento: 'Sem sinal da sessão', segundo_monitor: 'Segundo monitor',
  fala_continua: 'Fala contínua', microfone_indisponivel: 'Microfone indisponível',
  execucao_codigo: 'Execução de código', envio_similar: 'Envio similar a outra tentativa',
};

/** Detecção de rosto: alerta após 5 s sem rosto ou 2 amostras seguidas com 2+ rostos. */
export const NO_FACE_MS = 5_000;
export type FaceState = { noFaceSince: number | null; multi: number; alertedNoFace: boolean; alertedMulti: boolean };
export const FACE_START: FaceState = { noFaceSince: null, multi: 0, alertedNoFace: false, alertedMulti: false };

/** Recebe uma amostra (nº de rostos no instante `at`, em ms) e devolve o novo estado e, se houver, um alerta. Não repete o alerta até a condição passar. */
export function faceStep(s: FaceState, faces: number, at: number): { state: FaceState; alert?: ClientEvent } {
  const noFaceSince = faces === 0 ? s.noFaceSince ?? at : null;
  const multi = faces >= 2 ? s.multi + 1 : 0;
  const state: FaceState = { noFaceSince, multi, alertedNoFace: noFaceSince !== null && s.alertedNoFace, alertedMulti: multi > 0 && s.alertedMulti };
  if (noFaceSince !== null && !state.alertedNoFace && at - noFaceSince >= NO_FACE_MS) {
    return { state: { ...state, alertedNoFace: true }, alert: { type: 'sem_rosto', durationMs: at - noFaceSince } };
  }
  if (multi >= 2 && !state.alertedMulti) return { state: { ...state, alertedMulti: true }, alert: { type: 'dois_rostos', evidence: `${faces} rostos` } };
  return { state };
}

/**
 * Microfone: nível RMS (0–1) medido ~4×/s, sem gravar áudio. Voz perto do microfone fica em ~0,05–0,2;
 * sala silenciosa em ~0,001–0,01. Acima de VOICE_RMS por VOICE_MS seguidos vira uma fala_continua;
 * só volta a alertar depois de QUIET_MS de silêncio. Uma amostra baixa já zera a contagem.
 */
export const VOICE_RMS = 0.04;
export const VOICE_MS = 10_000;
export const QUIET_MS = 2_000;
export type VoiceState = { loudSince: number | null; quietSince: number | null; alerted: boolean };
export const VOICE_START: VoiceState = { loudSince: null, quietSince: null, alerted: false };

export function voiceStep(s: VoiceState, level: number, at: number): { state: VoiceState; alert?: ClientEvent } {
  const loud = level >= VOICE_RMS;
  const quietSince = loud ? null : s.quietSince ?? at;
  const state: VoiceState = { loudSince: loud ? s.loudSince ?? at : null, quietSince, alerted: s.alerted && !(quietSince !== null && at - quietSince >= QUIET_MS) };
  if (state.loudSince !== null && !state.alerted && at - state.loudSince >= VOICE_MS) {
    return { state: { ...state, alerted: true }, alert: { type: 'fala_continua', durationMs: at - state.loudSince } };
  }
  return { state };
}
