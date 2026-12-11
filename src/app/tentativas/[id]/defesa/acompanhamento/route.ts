import { NextResponse } from 'next/server';
import { getSession } from '@/server/session';
import { NotFoundError, PolicyError } from '@/server/learning';
import { getFollowupQuestion } from '@/server/followup';

export async function POST(_: Request, ctx: RouteContext<'/tentativas/[id]/defesa/acompanhamento'>) {
  const session = await getSession();
  if (!session) return new NextResponse('Não autenticado', { status: 401 });
  const { id } = await ctx.params;
  try {
    return NextResponse.json(await getFollowupQuestion(session, id), { headers: { 'cache-control': 'private, no-store' } });
  } catch (error) {
    if (error instanceof NotFoundError) return new NextResponse('Não encontrado', { status: 404 });
    if (error instanceof PolicyError) return new NextResponse(error.message, { status: 409 });
    throw error;
  }
}
