import 'server-only';

type HeaderSource = { get(name: string): string | null };

/** Origem pública do site: atrás de proxy reverso o host e o protocolo vêm em x-forwarded-*. */
export function publicOrigin(headers: HeaderSource, fallback: string): string {
  const url = new URL(fallback);
  const host = headers.get('x-forwarded-host') ?? headers.get('host');
  const proto = headers.get('x-forwarded-proto');
  if (host) url.host = host;
  if (proto) url.protocol = `${proto}:`;
  return url.origin;
}
