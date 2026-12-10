import { NextResponse } from 'next/server';
import { verifyStoredCredential } from '@/server/credential-verification';

export const dynamic = 'force-dynamic';

/** A credencial assinada continua disponível depois da revogação; o estado é consultado separadamente. */
export async function GET(_: Request, context: RouteContext<'/credentials/[id]'>) {
  const { id } = await context.params;
  const result = await verifyStoredCredential(id);
  if (result.status === 'not_found' || !result.credential) return new NextResponse('Não encontrado', { status: 404 });
  return new NextResponse(JSON.stringify(result.credential), {
    headers: { 'content-type': 'application/vc+ld+json; charset=utf-8', 'cache-control': 'no-store' },
  });
}
