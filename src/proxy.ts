import { NextResponse, type NextRequest } from 'next/server';
import { env } from '@/server/env';
import { publicOrigin } from '@/server/public-url';
import { SEB_CONFIG_KEY_HEADER, SEB_PASS_COOKIE, SEB_PASS_TTL_MS, createSebPass, isSebRequest, isValidSebPass } from '@/domain/seb';

/**
 * Prova de certificação só dentro do Safe Exam Browser (quando `SEB_CONFIG_KEYS` está definido).
 * Fica no proxy porque o SEB calcula o hash sobre a URL exata de cada requisição e só aqui ela está completa.
 * Cobre a página, o download do lote e o envio das saídas (Server Action = POST para a página).
 *
 * Entrada (carga completa): exige o header do SEB e emite o passe da tentativa (cookie curto).
 * Depois: header OU passe válido. O passe cobre a navegação interna do Next (`?_rsc=`), que o
 * servidor recebe sem a query e por isso não consegue conferir pelo hash.
 */
export function proxy(request: NextRequest) {
  const { SEB_CONFIG_KEYS, SESSION_SECRET } = env();
  if (!SEB_CONFIG_KEYS.length) return NextResponse.next();

  const attemptId = request.nextUrl.pathname.split('/')[2];
  const url = publicOrigin(request.headers, request.url) + request.nextUrl.pathname + request.nextUrl.search;
  const now = Date.now();

  if (isSebRequest(url, request.headers.get(SEB_CONFIG_KEY_HEADER), SEB_CONFIG_KEYS)) {
    const response = NextResponse.next();
    response.cookies.set(SEB_PASS_COOKIE, createSebPass(SESSION_SECRET, attemptId, now), {
      httpOnly: true,
      secure: url.startsWith('https:'),
      sameSite: 'strict',
      path: `/tentativas/${attemptId}`,
      maxAge: SEB_PASS_TTL_MS / 1000,
    });
    return response;
  }
  if (isValidSebPass(SESSION_SECRET, attemptId, request.cookies.get(SEB_PASS_COOKIE)?.value, now)) return NextResponse.next();

  if (request.method === 'GET' && request.nextUrl.pathname.endsWith('/desafio')) {
    return NextResponse.redirect(new URL(`/tentativas/${attemptId}/instrucoes`, request.url));
  }
  return new NextResponse('Abra a prova no Safe Exam Browser', { status: 403 });
}

export const config = {
  matcher: ['/tentativas/:id/desafio', '/tentativas/:id/desafio/:path*'],
};
