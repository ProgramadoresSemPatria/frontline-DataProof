import { NextResponse } from 'next/server';
import { getSession } from '@/server/session';
import { NotFoundError, PolicyError } from '@/server/learning';
import { MAX_PHOTO_BYTES, saveCheckInPhoto } from '@/server/integrity';
import { checkInKindSchema } from '@/domain/checkin';

/** Recebe a foto JPEG do check-in (?tipo=selfie|documento). */
export async function POST(req: Request, ctx: RouteContext<'/tentativas/[id]/checkin'>) {
  const session = await getSession();
  if (!session) return new NextResponse('Não autenticado', { status: 401 });
  const kind = checkInKindSchema.safeParse(new URL(req.url).searchParams.get('tipo'));
  if (!kind.success) return new NextResponse('Tipo inválido', { status: 400 });
  if (req.headers.get('content-type') !== 'image/jpeg') return new NextResponse('Use image/jpeg', { status: 415 });
  if (Number(req.headers.get('content-length') ?? 0) > MAX_PHOTO_BYTES) return new NextResponse('Foto grande demais', { status: 413 });
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return new NextResponse('Foto inválida', { status: 400 });
  if (bytes.length > MAX_PHOTO_BYTES) return new NextResponse('Foto grande demais', { status: 413 });
  const { id } = await ctx.params;
  try {
    await saveCheckInPhoto(session, id, kind.data, bytes);
    return new NextResponse(null, { status: 204 });
  } catch (e) {
    if (e instanceof NotFoundError || e instanceof PolicyError) return new NextResponse('Não encontrado', { status: 404 });
    throw e;
  }
}
