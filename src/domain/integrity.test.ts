import { describe, expect, it } from 'vitest';
import { CONSENT_VERSION, EVENT_LABELS, FACE_START, INTEGRITY_EVENT_TYPES, faceStep, type FaceState, clientEventsSchema, eventPenalty, hasConsent, integrityIndex, isSessionLive, isExamLive, SESSION_LIVE_MS, heartbeatGap, voiceStep, VOICE_START, VOICE_MS, VOICE_RMS, type VoiceState } from './integrity';

describe('clientEventsSchema', () => {
  it('aceita eventos válidos', () => {
    expect(clientEventsSchema.safeParse({ events: [{ type: 'trocou_aba', durationMs: 5000, evidence: 'aba nova' }] }).success).toBe(true);
  });
  it('recusa tipo desconhecido, lista vazia, duração e evidência inválidas', () => {
    expect(clientEventsSchema.safeParse({ events: [{ type: 'outro' }] }).success).toBe(false);
    expect(clientEventsSchema.safeParse({ events: [] }).success).toBe(false);
    expect(clientEventsSchema.safeParse({ events: Array(51).fill({ type: 'perdeu_foco' }) }).success).toBe(false);
    expect(clientEventsSchema.safeParse({ events: [{ type: 'perdeu_foco', durationMs: -1 }] }).success).toBe(false);
    expect(clientEventsSchema.safeParse({ events: [{ type: 'perdeu_foco', durationMs: 1.5 }] }).success).toBe(false);
    expect(clientEventsSchema.safeParse({ events: [{ type: 'perdeu_foco', evidence: 'x'.repeat(501) }] }).success).toBe(false);
  });
});

describe('integrityIndex', () => {
  it('sem eventos vale 100', () => expect(integrityIndex([])).toBe(100));
  it('não passa de 0', () => expect(integrityIndex(Array(10).fill({ type: 'dois_rostos' }))).toBe(0));
  it('sinal forte pesa mais que fraco', () => {
    expect(integrityIndex([{ type: 'dois_rostos' }])).toBeLessThan(integrityIndex([{ type: 'trocou_aba' }]));
  });
  it('execução de código antiga continua legível sem reduzir o índice, mas o navegador não registra novas', () => {
    expect(eventPenalty({ type: 'execucao_codigo' })).toBe(0);
    expect(integrityIndex([{ type: 'execucao_codigo' }])).toBe(100);
    expect(clientEventsSchema.safeParse({ events: [{ type: 'execucao_codigo', evidence: '{}' }] }).success).toBe(false);
  });
  it('duração aumenta a penalidade até o teto', () => {
    const p = (ms: number) => eventPenalty({ type: 'trocou_aba', durationMs: ms });
    expect(p(30_000)).toBeGreaterThan(p(0));
    expect(p(3_600_000)).toBe(p(600_000));
    expect(p(3_600_000)).toBe(9);
  });
});

describe('consentimento e sessão de prova', () => {
  it('exige a versão atual do termo', () => {
    expect(hasConsent(undefined)).toBe(false);
    expect(hasConsent({ version: 'lgpd-antigo' })).toBe(false);
    expect(hasConsent({ version: 'lgpd-2026-12-v2' })).toBe(false);
    expect(hasConsent({ version: CONSENT_VERSION })).toBe(true);
    expect(hasConsent({ version: 'lgpd-2026-12-v3' })).toBe(false);
    expect(hasConsent({ version: 'lgpd-2026-12-v5' })).toBe(false);
  });
  it('sessão viva só com batimento nos últimos 30 s', () => {
    const now = new Date('2026-12-07T12:00:00Z');
    expect(isSessionLive(undefined, now)).toBe(false);
    expect(isSessionLive(new Date(now.getTime() - 29_999), now)).toBe(true);
    expect(isSessionLive(new Date(now.getTime() - 30_000), now)).toBe(false);
  });
});

describe('faceStep', () => {
  const run = (samples: [number, number][]) => {
    let s: FaceState = FACE_START;
    const alerts = [];
    for (const [faces, at] of samples) { const r = faceStep(s, faces, at); s = r.state; if (r.alert) alerts.push(r.alert); }
    return alerts;
  };
  it('sem rosto por 5 s gera um alerta com a duração', () => {
    expect(run([[1, 0], [0, 1000], [0, 5000], [0, 6000]])).toEqual([{ type: 'sem_rosto', durationMs: 5000 }]);
  });
  it('menos de 5 s sem rosto não alerta', () => expect(run([[0, 0], [0, 4999], [1, 5000], [0, 6000]])).toEqual([]));
  it('não repete até o rosto voltar', () => {
    expect(run([[0, 0], [0, 5000], [0, 20000], [1, 21000], [0, 22000], [0, 27000]]).map(a => a.type)).toEqual(['sem_rosto', 'sem_rosto']);
  });
  it('dois rostos em 2 amostras seguidas', () => {
    expect(run([[2, 0]])).toEqual([]);
    expect(run([[2, 0], [1, 1000], [2, 2000]])).toEqual([]);
    expect(run([[2, 0], [3, 1000], [2, 2000]])).toEqual([{ type: 'dois_rostos', evidence: '3 rostos' }]);
    expect(run([[2, 0], [2, 1000], [1, 2000], [2, 3000], [2, 4000]]).length).toBe(2);
  });
});

describe('EVENT_LABELS', () => {
  it('tem rótulo para todo tipo', () => {
    for (const t of INTEGRITY_EVENT_TYPES) expect(EVENT_LABELS[t]).toBeTruthy();
  });
});

describe('isExamLive e câmera', () => {
  const now = new Date('2026-12-07T12:00:00Z');
  const ago = (ms: number) => new Date(now.getTime() - ms);
  it('exige termo atual e sessão viva', () => {
    expect(isExamLive({ consent: { version: CONSENT_VERSION }, examSession: { seenAt: ago(5_000) } }, now)).toBe(true);
    expect(isExamLive({ consent: { version: 'antiga' }, examSession: { seenAt: ago(5_000) } }, now)).toBe(false);
    expect(isExamLive({ consent: { version: CONSENT_VERSION }, examSession: { seenAt: ago(SESSION_LIVE_MS) } }, now)).toBe(false);
    expect(isExamLive({ consent: { version: CONSENT_VERSION } }, now)).toBe(false);
  });
  it('negar a câmera custa mais que ser flagrado sem rosto', () => {
    expect(eventPenalty({ type: 'camera_indisponivel' })).toBeGreaterThan(eventPenalty({ type: 'sem_rosto' }));
  });
});

describe('heartbeatGap', () => {
  const now = new Date('2026-12-07T12:00:00Z');
  it('só conta intervalo acima de 30 s', () => {
    expect(heartbeatGap(undefined, now)).toBeNull();
    expect(heartbeatGap(new Date(now.getTime() - SESSION_LIVE_MS), now)).toBeNull();
    expect(heartbeatGap(new Date(now.getTime() - 45_000), now)).toBe(45_000);
  });
});

describe('voiceStep', () => {
  const run = (samples: [number, number][]) => {
    let s: VoiceState = VOICE_START;
    const alerts = [];
    for (const [level, at] of samples) { const r = voiceStep(s, level, at); s = r.state; if (r.alert) alerts.push(r.alert); }
    return alerts;
  };
  const loud = (from: number, to: number) => Array.from({ length: (to - from) / 250 + 1 }, (_, i) => [0.1, from + i * 250] as [number, number]);
  it('voz por 10 s seguidos gera um alerta com a duração', () => {
    expect(run(loud(0, 12_000))).toEqual([{ type: 'fala_continua', durationMs: VOICE_MS }]);
  });
  it('uma amostra baixa zera a contagem (bipe intermitente não conta)', () => {
    expect(run([...loud(0, 9_000), [0.001, 9_250], ...loud(9_500, 18_000)])).toEqual([]);
  });
  it('não repete até 2 s de silêncio', () => {
    expect(run([...loud(0, 10_000), [0, 10_250], [0, 11_000], ...loud(11_250, 22_000)]).length).toBe(1);
    expect(run([...loud(0, 10_000), [0, 10_250], [0, 12_250], ...loud(12_500, 23_000)]).length).toBe(2);
  });
  it('limiar documentado', () => {
    expect(run(loud(0, 12_000).map(([, at]) => [VOICE_RMS - 0.001, at]))).toEqual([]);
    expect(eventPenalty({ type: 'fala_continua', durationMs: 60_000 })).toBe(3);
    expect(eventPenalty({ type: 'microfone_indisponivel' })).toBe(10);
  });
});
