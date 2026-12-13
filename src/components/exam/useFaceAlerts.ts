'use client';
import { useEffect, useRef, useState } from 'react';
import { FACE_START, faceStep, type ClientEvent } from '@/domain/integrity';

/** Uma foto JPEG pequena (até `maxWidth` px de largura) do quadro atual da câmera. */
export function snapshot(video: HTMLVideoElement, maxWidth = 320): Promise<Blob | null> {
  const w = Math.min(maxWidth, video.videoWidth);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = Math.round(video.videoHeight * (w / video.videoWidth));
  canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.6));
}

/** Câmera: detecção de rosto ~1 vez por segundo, só no navegador. Foto só no momento de um alerta. Devolve o ref do <video> de prévia. */
export function useFaceAlerts(active: boolean, base: string, record: (e: ClientEvent) => void) {
  const video = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<'pendente' | 'ligada' | 'indisponivel'>('pendente');
  useEffect(() => {
    if (!active) return;
    let stopped = false, timer: ReturnType<typeof setInterval> | undefined;
    let stream: MediaStream | undefined;
    let detector: { detectForVideo(v: HTMLVideoElement, t: number): { detections: unknown[] }; close(): void } | undefined;
    const unavailable = () => {
      if (stopped) return;
      setCamera('indisponivel');
      record({ type: 'camera_indisponivel' });
    };
    (async () => {
      try { stream = await navigator.mediaDevices.getUserMedia({ video: true }); } catch { unavailable(); return; }
      const v = video.current;
      if (stopped || !v) return;
      v.srcObject = stream;
      await v.play();
      const { FilesetResolver, FaceDetector } = await import('@mediapipe/tasks-vision');
      const files = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
      // Rostos reais passam de 0,8; o padrão (0,5) confunde formas simples (como a câmera falsa do Chrome) com rostos.
      detector = await FaceDetector.createFromOptions(files, { baseOptions: { modelAssetPath: '/mediapipe/blaze_face_short_range.tflite', delegate: 'CPU' }, runningMode: 'VIDEO', minDetectionConfidence: 0.75 });
      if (stopped) { detector.close(); return; }
      setCamera('ligada');
      let state = FACE_START;
      timer = setInterval(async () => {
        if (!detector || v.readyState < 2) return;
        const r = faceStep(state, detector.detectForVideo(v, performance.now()).detections.length, Date.now());
        state = r.state;
        if (!r.alert) return;
        record(r.alert);
        const photo = await snapshot(v);
        if (photo) fetch(`${base}/fotos?type=${r.alert.type}`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: photo }).catch(() => {});
      }, 1_000);
    })().catch(unavailable);
    return () => {
      stopped = true;
      clearInterval(timer);
      detector?.close();
      stream?.getTracks().forEach(t => t.stop());
    };
  }, [active, base, record]);
  return { camera, video };
}
