import { NextResponse } from 'next/server';
import { buildSebConfig } from '@/domain/seb-config';
import { env } from '@/server/env';
import { publicOrigin } from '@/server/public-url';

export const dynamic = 'force-dynamic';

/**
 * Arquivo `.seb` dinâmico do Plano B para o domínio da requisição,
 * alinhado à blacklist de 73 processos proibidos da E5 e `quitURL = {origem}/sair-prova`.
 */
export function GET(request: Request) {
  const siteUrl = publicOrigin(request.headers, request.url);
  const { SEB_QUIT_PASSWORD, SEB_EXAM_KEY_SALT } = env();
  const plist = buildSebConfig({
    siteUrl,
    quitPassword: SEB_QUIT_PASSWORD,
    examKeySaltBase64: SEB_EXAM_KEY_SALT,
  });

  return new NextResponse(plist, {
    headers: {
      'content-type': 'application/seb',
      'content-disposition': 'attachment; filename="dataproof.seb"',
      'cache-control': 'no-store',
    },
  });
}
