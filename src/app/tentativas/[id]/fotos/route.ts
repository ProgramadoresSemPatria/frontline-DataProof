import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getSession } from '@/server/session';
import { NotFoundError, PolicyError } from '@/server/learning';
import { MAX_PHOTO_BYTES, savePhoto } from '@/server/integrity';

const typeSchema = z.enum(['sem_rosto', 'dois_rostos']);

/** Recebe a foto JPEG de um alerta de rosto (?type=sem_rosto|dois_rostos). */
export async function POST(req: Request, ctx: RouteContext<'/tentativas/[id]/fotos'>) {
  const session = await getSession();
  if (!session) return new NextResponse('Não autenticado', { status: 401 });
  const type = typeSchema.safeParse(new URL(req.url).searchParams.get('type'));
  if (!type.success) return new NextResponse('Tipo inválido', { status: 400 });
  if (req.headers.get('content-type') !== 'image/jpeg') return new NextResponse('Use image/jpeg', { status: 415 });
  if (Number(req.headers.get('content-length') ?? 0) > MAX_PHOTO_BYTES) return new NextResponse('Foto grande demais', { status: 413 });
  const bytes = new Uint8Array(await req.arrayBuffer());
  // Todo JPEG começa com FF D8 FF; recusa qualquer outro conteúdo com o rótulo de JPEG.
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return new NextResponse('Foto inválida', { status: 400 });
  if (bytes.length > MAX_PHOTO_BYTES) return new NextResponse('Foto grande demais', { status: 413 });
  const { id } = await ctx.params;
  try {
    await savePhoto(session, id, type.data, bytes);
    return new NextResponse(null, { status: 204 });
  } catch (e) {
    if (e instanceof NotFoundError || e instanceof PolicyError) return new NextResponse('Não encontrado', { status: 404 });
    throw e;
  }
}
