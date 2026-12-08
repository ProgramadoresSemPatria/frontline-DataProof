import { NextResponse } from 'next/server';
import { env } from '@/server/env';
import { publicOrigin } from '@/server/public-url';
import { buildSebConfig } from '@/domain/seb-config';

/**
 * Arquivo de configuração do SEB para este domínio. O link sebs://<host>/dataproof.seb abre o SEB com ele.
 * A Config Key deste arquivo é a que vai em SEB_CONFIG_KEYS (ver docs/seb.md).
 */
export function GET(request: Request) {
  const siteUrl = publicOrigin(request.headers, request.url);
  return new NextResponse(buildSebConfig({ siteUrl, quitPassword: env().SEB_QUIT_PASSWORD }), {
    headers: {
      'content-type': 'application/seb',
      'content-disposition': 'attachment; filename="dataproof.seb"',
      'cache-control': 'no-store',
    },
  });
}
