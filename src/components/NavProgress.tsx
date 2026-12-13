'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';

/** Fio de progresso no topo durante a navegação entre páginas internas (só apresentação). */
function Bar() {
  const route = `${usePathname()}?${useSearchParams().toString()}`;
  // Rota em que o clique aconteceu; quando a rota atual muda, a navegação terminou.
  const [from, setFrom] = useState<string | null>(null);
  const state = from === null ? 'idle' : from === route ? 'loading' : 'done';

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.('a[href]');
      if (!(link instanceof HTMLAnchorElement) || link.target === '_blank' || link.hasAttribute('download')) return;
      const url = new URL(link.href, location.href);
      if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search)) return;
      setFrom(`${location.pathname}?${location.search.replace(/^\?/, '')}`);
    }
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  // Some depois de completar; em rede lenta ou navegação cancelada, não fica preso.
  useEffect(() => {
    if (state === 'idle') return;
    const timer = setTimeout(() => setFrom(null), state === 'done' ? 600 : 10_000);
    return () => clearTimeout(timer);
  }, [state]);

  return <div className="dp-nav-progress" data-state={state} aria-hidden="true" />;
}

export function NavProgress() {
  return (
    <Suspense fallback={null}>
      <Bar />
    </Suspense>
  );
}
