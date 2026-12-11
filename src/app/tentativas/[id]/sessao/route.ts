import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getSession } from '@/server/session';
import { NotFoundError, PolicyError } from '@/server/learning';
import { beatExamSession, startExamSession } from '@/server/integrity';

const bodySchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('start'), resumeId: z.string().uuid().optional() }),
  z.object({ action: z.literal('beat'), id: z.string().min(1).max(100) }),
]);

/** Sessão única: `start` abre ou retoma a sessão da mesma aba; `beat` mantém viva ou responde 409 se substituída. */
export async function POST(req: Request, ctx: RouteContext<'/tentativas/[id]/sessao'>) {
  const session = await getSession();
  if (!session) return new NextResponse('Não autenticado', { status: 401 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) return new NextResponse('Pedido inválido', { status: 400 });
  const { id } = await ctx.params;
  try {
    if (parsed.data.action === 'start') return NextResponse.json({ id: await startExamSession(session, id, parsed.data.resumeId) });
    if (await beatExamSession(session, id, parsed.data.id)) return NextResponse.json({ ok: true });
    return new NextResponse('Sessão substituída', { status: 409 });
  } catch (e) {
    if (e instanceof NotFoundError || e instanceof PolicyError) return new NextResponse('Não encontrado', { status: 404 });
    throw e;
  }
}
