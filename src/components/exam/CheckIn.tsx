'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CHECKIN_KINDS, CHECKIN_LABELS, type CheckInKind } from '@/domain/checkin';
import { snapshot } from './useFaceAlerts';

const HINT: Record<CheckInKind, string> = {
  selfie: 'Olhe para a câmera, com o rosto inteiro visível e boa iluminação.',
  documento: 'Mostre o documento oficial com foto (RG, CNH ou passaporte) de frente para a câmera.',
};

/** Check-in antes da prova: selfie e foto do documento tiradas pela câmera; o servidor só inicia a prova com as duas. */
export function CheckIn({ attemptId, done }: { attemptId: string; done: CheckInKind[] }) {
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<'pendente' | 'ligada' | 'indisponivel'>('pendente');
  const [sent, setSent] = useState<CheckInKind[]>(done);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const next = CHECKIN_KINDS.find(kind => !sent.includes(kind));

  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;
    navigator.mediaDevices?.getUserMedia({ video: true }).then(s => {
      if (cancelled) { s.getTracks().forEach(t => t.stop()); return; }
      stream = s;
      if (video.current) { video.current.srcObject = s; video.current.play().catch(() => {}); }
      setCamera('ligada');
    }).catch(() => setCamera('indisponivel'));
    return () => { cancelled = true; stream?.getTracks().forEach(t => t.stop()); };
  }, []);

  async function capture() {
    if (!next || !video.current?.videoWidth) return;
    setBusy(true);
    setError('');
    const blob = await snapshot(video.current, 640);
    const res = blob && await fetch(`/tentativas/${attemptId}/checkin?tipo=${next}`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: blob }).catch(() => null);
    setBusy(false);
    if (!res?.ok) { setError('Não foi possível enviar a foto. Tente de novo.'); return; }
    const updated = [...sent, next];
    setSent(updated);
    if (CHECKIN_KINDS.every(kind => updated.includes(kind))) router.refresh();
  }

  return (
    <section className="card" aria-label="Check-in">
      <h3>Check-in: selfie e documento</h3>
      <p className="small muted">Antes da prova, tire uma selfie e uma foto do seu documento com foto. Sem as duas, a prova não começa.</p>
      <ol className="small">
        {CHECKIN_KINDS.map(kind => <li key={kind}>{CHECKIN_LABELS[kind]}: {sent.includes(kind) ? <b>enviada</b> : kind === next ? 'pendente' : 'aguardando'}</li>)}
      </ol>
      {camera === 'indisponivel'
        ? <p className="error" role="alert">Câmera indisponível. Permita o acesso à câmera no navegador e recarregue a página.</p>
        : <video ref={video} muted playsInline aria-label="Câmera do check-in" style={{ width: '100%', maxWidth: 480, borderRadius: 8, background: '#000' }} />}
      {next && <p className="small">{HINT[next]}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {next
        ? <button onClick={capture} disabled={busy || camera !== 'ligada'}>{next === 'selfie' ? 'Tirar selfie' : 'Fotografar documento'}</button>
        : <p role="status">Check-in concluído.</p>}
    </section>
  );
}
