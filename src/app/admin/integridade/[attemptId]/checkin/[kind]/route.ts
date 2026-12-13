import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getSession } from '@/server/session';
import { col, db } from '@/server/db';
import { getCheckInPhoto } from '@/server/integrity';
import { checkInKindSchema } from '@/domain/checkin';

/** Foto do check-in, só para admin. */
export async function GET(_: Request, ctx: RouteContext<'/admin/integridade/[attemptId]/checkin/[kind]'>) {
  const session = await getSession();
  if (!session) return new NextResponse('Não autenticado', { status: 401 });
  const user = await col.users(await db()).findOne({ _id: session.userId }, { projection: { role: 1 } });
  const { attemptId, kind } = await ctx.params;
  const parsed = checkInKindSchema.safeParse(kind);
  if (user?.role !== 'admin' || !ObjectId.isValid(attemptId) || !parsed.success) return new NextResponse('Não encontrado', { status: 404 });
  const photo = await getCheckInPhoto(new ObjectId(attemptId), parsed.data);
  if (!photo) return new NextResponse('Não encontrado', { status: 404 });
  return new NextResponse(Buffer.from(photo.data.buffer), { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
}
