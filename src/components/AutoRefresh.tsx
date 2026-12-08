'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Recarrega os dados do servidor a cada `ms`. */
export function AutoRefresh({ ms }: { ms: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), ms);
    return () => clearInterval(t);
  }, [router, ms]);
  return null;
}
