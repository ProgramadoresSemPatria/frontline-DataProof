'use client';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { EVENT_LABELS, type ClientEvent, type IntegrityEventType } from '@/domain/integrity';
import { useFaceAlerts } from './exam/useFaceAlerts';
import { useMicAlerts } from './exam/useMicAlerts';

type Phase = 'idle' | 'running' | 'paused' | 'blocked' | 'disqualified';
type Summary = { index: number; events: { type: IntegrityEventType; at: string }[] };

/**
 * Modo prova no navegador: tela cheia obrigatória, desclassificação ao sair e sessão única.
 * Os eventos são só sinais para o índice de integridade; a decisão final é humana.
 */
export function ExamMode({ attemptId, children }: { attemptId: string; children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [count, setCount] = useState(0);
  const [error, setError] = useState('');
  const queue = useRef<ClientEvent[]>([]);
  const sessionId = useRef('');
  // Abrir o seletor de arquivos do sistema tira o foco da janela (e, em alguns celulares, sai da tela cheia).
  // Enquanto ele está aberto, esses sinais são ignorados; zera quando a janela recupera o foco.
  const picking = useRef(false);
  // Um só canal por aba: um BroadcastChannel não recebe as próprias mensagens.
  const channel = useRef<BroadcastChannel | null>(null);
  const base = `/tentativas/${attemptId}`;
  const [summary, setSummary] = useState<Summary | null>(null);

  const record = useCallback((e: ClientEvent) => { queue.current.push(e); setCount(c => c + 1); }, []);

  async function start() {
    setError('');
    try {
      await document.documentElement.requestFullscreen();
    } catch {
      setError('Não foi possível entrar em tela cheia. Permita a tela cheia no navegador e tente de novo.');
      return;
    }
    // Trava teclas como Esc (só Chrome/Edge em tela cheia); sem suporte, segue normalmente.
    try { await (navigator as Navigator & { keyboard?: { lock?: () => Promise<void> } }).keyboard?.lock?.(); } catch {}
    const sessionKey = `dp-exam-session-${attemptId}`;
    let resumeId = sessionStorage.getItem(sessionKey) ?? undefined;
    if (resumeId && channel.current) {
      const probeId = crypto.randomUUID();
      let anotherTabHasSession = false;
      const onSessionProbe = (event: MessageEvent) => {
        const message = event.data as { type?: string; probeId?: string; sessionId?: string };
        if (message.type === 'session-present' && message.probeId === probeId && message.sessionId === resumeId) anotherTabHasSession = true;
      };
      channel.current.addEventListener('message', onSessionProbe);
      channel.current.postMessage({ type: 'probe-session', probeId, sessionId: resumeId });
      await new Promise(resolve => window.setTimeout(resolve, 150));
      channel.current.removeEventListener('message', onSessionProbe);
      if (anotherTabHasSession) resumeId = undefined;
    }
    const res = await fetch(`${base}/sessao`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'start', resumeId }) }).catch(() => null);
    if (!res?.ok) { setError('Não foi possível iniciar a prova. Recarregue a página.'); return; }
    sessionId.current = (await res.json()).id;
    sessionStorage.setItem(sessionKey, sessionId.current);
    channel.current?.postMessage({ type: 'nova-sessao', sessionId: sessionId.current });
    setPhase('running');
  }

  const active = phase === 'running' || phase === 'paused';

  // Envio em lote a cada 3 s e no pagehide (sendBeacon sobrevive ao fechamento da aba).
  useEffect(() => {
    if (!active) return;
    const flush = (beacon = false) => {
      if (!queue.current.length) return;
      const events = queue.current.splice(0, 50);
      const body = JSON.stringify({ events });
      if (beacon) navigator.sendBeacon(`${base}/eventos`, new Blob([body], { type: 'application/json' }));
      else fetch(`${base}/eventos`, { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => { queue.current.unshift(...events); });
    };
    const timer = setInterval(flush, 3_000);
    const onHide = () => flush(true);
    window.addEventListener('pagehide', onHide);
    return () => { clearInterval(timer); window.removeEventListener('pagehide', onHide); flush(); };
  }, [active, base]);

  const { camera, video } = useFaceAlerts(active, base, record);
  const mic = useMicAlerts(active, record);

  // Segundo monitor (Chrome/Edge): um evento cada vez que a tela passa a ser estendida.
  useEffect(() => {
    const scr = window.screen as Screen & { isExtended?: boolean } & EventTarget;
    if (!active || scr.isExtended === undefined) return;
    let extended = false;
    const check = () => {
      if (scr.isExtended && !extended) record({ type: 'segundo_monitor' });
      extended = !!scr.isExtended;
    };
    check();
    scr.addEventListener?.('change', check);
    return () => scr.removeEventListener?.('change', check);
  }, [active, record]);

  // Painel do aluno: índice e últimos eventos a cada 5 s.
  useEffect(() => {
    if (!active) return;
    const load = () => fetch(`${base}/eventos`).then(r => (r.ok ? r.json() : null)).then(s => { if (s) setSummary(s); }).catch(() => {});
    load();
    const timer = setInterval(load, 5_000);
    return () => clearInterval(timer);
  }, [active, base]);

  // Sessão única: batimento a cada 10 s (409 = aberta em outro lugar) e aviso entre abas.
  useEffect(() => {
    if (!active) return;
    const beat = async () => {
      const res = await fetch(`${base}/sessao`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'beat', id: sessionId.current }) }).catch(() => null);
      if (res?.status === 409) setPhase('blocked');
    };
    const timer = setInterval(beat, 10_000);
    return () => clearInterval(timer);
  }, [active, base]);

  useEffect(() => {
    const c = channel.current = new BroadcastChannel(`dp-exam-${attemptId}`);
    c.onmessage = e => {
      const message = e.data as { type?: string; probeId?: string; sessionId?: string };
      if (message.type === 'probe-session' && message.sessionId === sessionId.current && sessionId.current) {
        c.postMessage({ type: 'session-present', probeId: message.probeId, sessionId: sessionId.current });
      } else if (message.type === 'nova-sessao' && message.sessionId !== sessionId.current) {
        setPhase(p => (p === 'idle' ? p : 'blocked'));
      }
    };
    return () => c.close();
  }, [attemptId]);

  useEffect(() => {
    if (phase === 'blocked' && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }, [phase]);

  // Sinais do navegador enquanto a prova está ativa.
  useEffect(() => {
    if (!active) return;
    let hiddenAt = 0, blurAt = 0;
    let pageLeaving = false;
    let disqualificationStarted = false;
    let tabSwitchTimer = 0;
    const disqualify = (reason: 'trocou_aba' | 'saiu_tela_cheia' = 'trocou_aba') => {
      if (!hiddenAt || pageLeaving || picking.current || disqualificationStarted) return;
      disqualificationStarted = true;
      const durationMs = Date.now() - hiddenAt;
      setPhase('disqualified');
      fetch(`${base}/eventos`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ events: [{ type: reason, durationMs }] }), keepalive: true,
      }).then(res => {
        if (res.ok) queue.current = [];
      }).catch(() => {});
    };
    const onPageHide = () => {
      // visibilitychange(hidden) também ocorre antes de recarregar/navegar; pagehide cancela o falso positivo.
      pageLeaving = true;
      window.clearTimeout(tabSwitchTimer);
    };
    const onFullscreen = () => {
      if (!document.fullscreenElement) {
        if (picking.current) return;
        hiddenAt ||= Date.now();
        disqualify('saiu_tela_cheia');
      }
    };
    const onVisibility = () => {
      if (picking.current) return;
      if (document.hidden) {
        hiddenAt = Date.now();
        // Adia até o próximo ciclo para deixar o pagehide de recarga cancelar a classificação.
        tabSwitchTimer = window.setTimeout(disqualify, 250);
      } else if (hiddenAt) {
        window.clearTimeout(tabSwitchTimer);
        disqualify();
        hiddenAt = 0;
      }
    };
    // A perda de foco também cobre navegadores sem visibilitychange ao trocar de aba.
    const onBlur = () => {
      if (picking.current) return;
      blurAt = Date.now();
      // Alguns navegadores emitem blur sem visibilitychange ao trocar de aba.
      if (!hiddenAt) {
        hiddenAt = blurAt;
        tabSwitchTimer = window.setTimeout(disqualify, 250);
      }
    };
    const onFocus = () => {
      if (picking.current) {
        picking.current = false;
        // O seletor pode tirar da tela cheia; essa exceção não encerra a tentativa.
        if (!document.fullscreenElement) setPhase(p => (p === 'running' ? 'paused' : p));
        return;
      }
      if (hiddenAt) {
        window.clearTimeout(tabSwitchTimer);
        disqualify();
        hiddenAt = 0;
        return;
      }
      if (blurAt) { record({ type: 'perdeu_foco', durationMs: Date.now() - blurAt }); blurAt = 0; }
    };
    document.addEventListener('fullscreenchange', onFullscreen);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreen);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      window.clearTimeout(tabSwitchTimer);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
    };
  }, [active, base, record]);

  if (phase === 'blocked') return (
    <section className="card" role="alert"><h3>Esta prova foi aberta em outra aba ou dispositivo</h3>
      <p className="small muted">Só uma sessão de prova pode ficar aberta. Continue na outra aba ou recarregue esta página para retomar aqui (a outra será encerrada e o evento fica registrado).</p></section>
  );

  if (phase === 'disqualified') return (
    <section className="card" role="alert"><h3>Tentativa desclassificada</h3>
      <p className="small muted">A prova foi ocultada, a tela cheia foi encerrada ou o foco foi perdido. O servidor encerrou esta tentativa e não aceita retomada nem envio.</p></section>
  );

  if (phase === 'idle') return (
    <section className="card"><h3>Modo prova</h3>
      <p className="small muted">A prova abre em tela cheia e usa câmera e microfone. Prepare um lugar tranquilo antes de começar.</p>
      <details className="challenge-disclosure"><summary>Regras de integridade da prova</summary>
      <ul className="small">
        <li>A prova roda em tela cheia. Sair dela ou trocar de aba desclassifica a tentativa, sem retomada.</li>
        <li>Colar texto é bloqueado e registrado como evento de integridade.</li>
        <li>Copiar, colar, recortar, arrastar e o clique direito ficam bloqueados na área da prova.</li>
        <li>Câmera e microfone ficam ligados: sem rosto, mais de um rosto e fala contínua por 10 s viram eventos (nada é gravado).</li>
        <li>Um segundo monitor conectado também é registrado.</li>
        <li>Só uma aba ou dispositivo por vez: abrir a prova em outro lugar bloqueia este.</li>
        <li>Recarregar esta mesma aba retoma a sessão somente enquanto a tentativa não tiver sido desclassificada. O seletor de arquivos não gera penalidade.</li>
      </ul>
      </details>
      {error && <p className="error" role="alert">{error}</p>}
      <button onClick={start}>Iniciar prova (tela cheia)</button>
    </section>
  );

  const block = (e: { preventDefault(): void }) => e.preventDefault();
  const blockAndRecord = (e: { preventDefault(): void }) => { e.preventDefault(); record({ type: 'tentou_colar' }); };
  return (
    <div data-exam-area onCopy={block} onCut={block} onContextMenu={block} onDragOver={block} onPaste={blockAndRecord} onDrop={blockAndRecord}
      onClickCapture={e => { if (e.target instanceof HTMLInputElement && e.target.type === 'file') picking.current = true; }}>
      <section className="exam-status" aria-label="Status da prova">
        <div>
          <p className="small muted" aria-live="polite">Prova em andamento · eventos registrados: {count}
            {camera === 'indisponivel' && <> · <span className="error">Câmera indisponível</span></>}
            {mic !== null && <> · <span title="Só o nível é medido; nada é gravado">Microfone: <meter min={0} max={0.2} value={mic} aria-label="Nível do microfone" /></span></>}</p>
          {summary && <>
            <p className="small">Índice de integridade: <strong>{summary.index}</strong></p>
            {summary.events.length > 0 && <ul className="small muted">{summary.events.slice(0, 3).map((e, i) =>
              <li key={i}>{EVENT_LABELS[e.type]} · {new Date(e.at).toLocaleTimeString('pt-BR')}</li>)}</ul>}
          </>}
        </div>
        <video ref={video} muted playsInline aria-label="Prévia da câmera" hidden={camera === 'indisponivel'} />
      </section>
      {phase === 'paused' ? (
        <section className="card"><h3>Prova pausada</h3>
          <p className="small muted">O seletor de arquivos suspendeu a tela cheia. Feche-o para continuar.</p>
          <button onClick={() => document.documentElement.requestFullscreen().then(() => setPhase('running')).catch(() => {})}>Continuar em tela cheia</button>
        </section>
      ) : children}
    </div>
  );
}
