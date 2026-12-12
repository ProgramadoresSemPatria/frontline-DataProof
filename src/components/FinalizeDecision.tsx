'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

const RETRY_INTERVAL_MS = 2_000;
const MAX_CHECKS = 15;
const OFFLINE_MESSAGE = 'Não foi possível consultar o resultado. Sua entrevista está salva.';

export function FinalizeDecision({ attemptId }: { attemptId: string }) {
  const router = useRouter();
  const [retry, setRetry] = useState(0);
  const [status, setStatus] = useState({ message: 'Calculando o resultado…', stopped: false });

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function check(remaining: number) {
      try {
        const response = await fetch(`/tentativas/${attemptId}/decisao`, { method: 'POST', signal: controller.signal });
        if (controller.signal.aborted) return;
        const waiting = response.status === 202;
        if (response.ok && !waiting) {
          setStatus({ message: 'Resultado registrado.', stopped: false });
          router.refresh();
          return;
        }
        const message = waiting || response.status === 409 ? await response.text() : OFFLINE_MESSAGE;
        if (controller.signal.aborted) return;
        const stopped = !waiting || remaining <= 1;
        setStatus({ message, stopped });
        if (!stopped) timer = setTimeout(() => void check(remaining - 1), RETRY_INTERVAL_MS);
      } catch {
        if (!controller.signal.aborted) setStatus({ message: OFFLINE_MESSAGE, stopped: true });
      }
    }
    void check(MAX_CHECKS);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [attemptId, retry, router]);

  return <>
    <p role="status">{status.message}</p>
    {status.stopped && <button type="button" onClick={() => {
      setStatus({ message: 'Calculando o resultado…', stopped: false });
      setRetry(current => current + 1);
    }}>Consultar novamente</button>}
  </>;
}
