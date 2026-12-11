import 'server-only';
import { z } from 'zod';

type HeaderSource = { get(name: string): string | null };

const ForwardedProtoSchema = z.enum(['http', 'https']);
const ForwardedHostSchema = z
  .string()
  .min(1)
  .max(255)
  .regex(/^(?:\[[a-fA-F0-9:]+\]|[a-zA-Z0-9.-]+)(?::\d{1,5})?$/);

function firstHeaderValue(raw: string | null): string | undefined {
  const first = raw?.split(',')[0]?.trim();
  return first || undefined;
}

/**
 * Reconstrói a origem pública do site respeitando `x-forwarded-host` e `x-forwarded-proto`
 * atrás de proxies reversos (Vercel, Nginx, Cloudflare), com validação estrita via Zod
 * contra cabeçalhos malformados ou injeção de caminho/credenciais.
 */
export function publicOrigin(headers: HeaderSource, fallback: string): string {
  const fallbackUrl = new URL(fallback);
  const rawHost = firstHeaderValue(headers.get('x-forwarded-host')) ?? firstHeaderValue(headers.get('host'));
  const rawProto = firstHeaderValue(headers.get('x-forwarded-proto'))?.toLowerCase();

  const parsedHost = ForwardedHostSchema.safeParse(rawHost);
  const parsedProto = ForwardedProtoSchema.safeParse(rawProto);

  const protocol = parsedProto.success ? parsedProto.data : fallbackUrl.protocol.replace(/:$/, '');
  const host = parsedHost.success ? parsedHost.data : fallbackUrl.host;

  return new URL(`${protocol}://${host}`).origin;
}
