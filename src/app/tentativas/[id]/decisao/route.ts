import { NextResponse } from 'next/server';
import { getSession } from '@/server/session';
import { NotFoundError, PolicyError } from '@/server/learning';
import { decideAttempt, DecisionPendingError, getAttemptDecision } from '@/server/decision';

export async function GET(_: Request, ctx: RouteContext<'/tentativas/[id]/decisao'>) {
  const session = await getSession();
  if (!session) return new NextResponse('Não autenticado', { status: 401 });
  const { id } = await ctx.params;
  try {
    const result = await getAttemptDecision(session, id);
    return NextResponse.json(result, { headers: { 'cache-control': 'private, no-store' } });
  } catch (error) {
    if (error instanceof NotFoundError) return new NextResponse('Não encontrado', { status: 404 });
    throw error;
  }
}

export async function POST(_: Request, ctx: RouteContext<'/tentativas/[id]/decisao'>) {
  const session = await getSession();
  if (!session) return new NextResponse('Não autenticado', { status: 401 });
  const { id } = await ctx.params;
  try {
    return NextResponse.json(await decideAttempt(session, id), { headers: { 'cache-control': 'private, no-store' } });
  } catch (error) {
    if (error instanceof NotFoundError) return new NextResponse('Não encontrado', { status: 404 });
    if (error instanceof DecisionPendingError) return new NextResponse(error.message, { status: 202, headers: { 'cache-control': 'private, no-store' } });
    if (error instanceof PolicyError) return new NextResponse(error.message, { status: 409 });
    throw error;
  }
}
