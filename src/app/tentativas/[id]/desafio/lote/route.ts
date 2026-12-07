import { NextResponse } from 'next/server';
import { getSession } from '@/server/session';
import { datasetFor } from '@/server/challenge';
import { NotFoundError, PolicyError } from '@/server/learning';

/** Download do lote da variante desta tentativa (só o dono ou admin). */
export async function GET(_: Request, ctx: RouteContext<'/tentativas/[id]/desafio/lote'>) {
  const session = await getSession();
  if (!session) return new NextResponse('Não autenticado', { status: 401 });
  const { id } = await ctx.params;
  try {
    const { csv } = await datasetFor(session, id);
    return new NextResponse(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="vendas.csv"', 'cache-control': 'private, no-store' } });
  } catch (e) {
    if (e instanceof NotFoundError || e instanceof PolicyError) return new NextResponse('Não encontrado', { status: 404 });
    throw e;
  }
}
