import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getSession } from '@/server/session';
import { col, db } from '@/server/db';
import { getPhoto } from '@/server/integrity';

/** Foto de alerta, só para admin. */
export async function GET(_: Request, ctx: RouteContext<'/admin/integridade/[attemptId]/fotos/[photoId]'>) {
  const session = await getSession();
  if (!session) return new NextResponse('Não autenticado', { status: 401 });
  const user = await col.users(await db()).findOne({ _id: session.userId }, { projection: { role: 1 } });
  const { attemptId, photoId } = await ctx.params;
  if (user?.role !== 'admin' || !ObjectId.isValid(attemptId) || !ObjectId.isValid(photoId)) return new NextResponse('Não encontrado', { status: 404 });
  const photo = await getPhoto(new ObjectId(attemptId), new ObjectId(photoId));
  if (!photo) return new NextResponse('Não encontrado', { status: 404 });
  return new NextResponse(Buffer.from(photo.data.buffer), { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
}
