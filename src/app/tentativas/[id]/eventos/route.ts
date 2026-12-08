import { NextResponse } from 'next/server';
import { getSession } from '@/server/session';
import { getOwnAttempt, NotFoundError, PolicyError } from '@/server/learning';
import { integritySummary, recordEvents } from '@/server/integrity';
import { clientEventsSchema } from '@/domain/integrity';

const notFound = () => new NextResponse('Não encontrado', { status: 404 });

/** Recebe eventos de integridade do aluno dono da tentativa. */
export async function POST(req: Request, ctx: RouteContext<'/tentativas/[id]/eventos'>) {
  const session = await getSession();
  if (!session) return new NextResponse('Não autenticado', { status: 401 });
  const body = await req.json().catch(() => undefined);
  const parsed = clientEventsSchema.safeParse(body);
  if (!parsed.success) return new NextResponse('Eventos inválidos', { status: 400 });
  // Cabeçalho do SEB não é verificado aqui; a validação real fica no branch frente-e/seb-original.
  const origin = req.headers.has('x-safeexambrowser-configkeyhash') ? 'app' : 'navegador';
  const { id } = await ctx.params;
  try {
    await recordEvents(session, id, parsed.data.events, origin);
    return new NextResponse(null, { status: 204 });
  } catch (e) {
    if (e instanceof NotFoundError || e instanceof PolicyError) return notFound();
    throw e;
  }
}

/** Resumo de integridade (dono ou admin). */
export async function GET(_: Request, ctx: RouteContext<'/tentativas/[id]/eventos'>) {
  const session = await getSession();
  if (!session) return new NextResponse('Não autenticado', { status: 401 });
  const { id } = await ctx.params;
  try {
    const attempt = await getOwnAttempt(session, id);
    return NextResponse.json(await integritySummary(attempt._id), { headers: { 'cache-control': 'private, no-store' } });
  } catch (e) {
    if (e instanceof NotFoundError || e instanceof PolicyError) return notFound();
    throw e;
  }
}
