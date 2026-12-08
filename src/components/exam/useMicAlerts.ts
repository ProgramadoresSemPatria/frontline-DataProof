'use client';
import { useEffect, useState } from 'react';
import { VOICE_START, voiceStep, type ClientEvent } from '@/domain/integrity';

/**
 * Microfone: só o nível (RMS) é medido, ~4 vezes por segundo, com Web Audio. Nenhum áudio é gravado ou enviado.
 * Pedido separado da câmera: negar um não desliga o outro. Devolve o nível atual (0–1) ou null se indisponível.
 */
export function useMicAlerts(active: boolean, record: (e: ClientEvent) => void) {
  const [level, setLevel] = useState<number | null>(null);
  useEffect(() => {
    if (!active) return;
    let stopped = false, timer: ReturnType<typeof setInterval> | undefined;
    let stream: MediaStream | undefined, ctx: AudioContext | undefined;
    (async () => {
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch {
        if (!stopped) record({ type: 'microfone_indisponivel' });
        return;
      }
      if (stopped) { stream.getTracks().forEach(t => t.stop()); return; }
      ctx = new AudioContext();
      ctx.resume().catch(() => {});
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      let state = VOICE_START;
      timer = setInterval(() => {
        analyser.getFloatTimeDomainData(buf);
        const rms = Math.sqrt(buf.reduce((s, x) => s + x * x, 0) / buf.length);
        setLevel(rms);
        const r = voiceStep(state, rms, Date.now());
        state = r.state;
        if (r.alert) record(r.alert);
      }, 250);
    })();
    return () => {
      stopped = true;
      clearInterval(timer);
      stream?.getTracks().forEach(t => t.stop());
      ctx?.close().catch(() => {});
    };
  }, [active, record]);
  return level;
}
