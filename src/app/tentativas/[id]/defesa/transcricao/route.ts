import { NextResponse } from 'next/server';
import { getSession } from '@/server/session';
import { NotFoundError, PolicyError } from '@/server/learning';
import { audioInputSchema, hasAudioSignature, MAX_AUDIO_BYTES } from '@/domain/defense-audio';
import { defenseProgress, transcribeAnswer } from '@/server/transcription';

const MAX_MULTIPART_BYTES = MAX_AUDIO_BYTES + 64 * 1024;

/** Lê com teto mesmo quando o cliente omite ou mente no Content-Length. */
async function boundedFormData(req: Request) {
  if (Number(req.headers.get('content-length') ?? 0) > MAX_MULTIPART_BYTES) return null;
  if (!req.headers.get('content-type')?.startsWith('multipart/form-data;')) return null;
  const reader = req.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_MULTIPART_BYTES) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  return new Request(req.url, { method: 'POST', headers: { 'content-type': req.headers.get('content-type')! }, body }).formData().catch(() => null);
}

export async function POST(req: Request, ctx: RouteContext<'/tentativas/[id]/defesa/transcricao'>) {
  const session = await getSession();
  if (!session) return new NextResponse('Não autenticado', { status: 401 });
  const form = await boundedFormData(req);
  if (!form) return new NextResponse('Áudio inválido ou grande demais', { status: 413 });
  const audio = form.get('audio');
  if (!(audio instanceof File)) return new NextResponse('Áudio obrigatório', { status: 400 });
  const input = audioInputSchema.safeParse({ questionIndex: form.get('questionIndex'), mimeType: audio.type.split(';')[0] });
  if (!input.success) return new NextResponse('Formato ou pergunta inválidos', { status: 400 });
  if (!audio.size || audio.size > MAX_AUDIO_BYTES) return new NextResponse('Áudio vazio ou grande demais', { status: 413 });
  const bytes = new Uint8Array(await audio.arrayBuffer());
  if (!hasAudioSignature(input.data.mimeType, bytes)) return new NextResponse('Arquivo de áudio inválido', { status: 400 });
  const { id } = await ctx.params;
  try {
    const transcript = await transcribeAnswer(session, id, input.data.questionIndex as 0 | 1 | 2, input.data.mimeType, bytes);
    return NextResponse.json({ transcript }, { headers: { 'cache-control': 'private, no-store' } });
  } catch (error) {
    if (error instanceof NotFoundError) return new NextResponse('Não encontrado', { status: 404 });
    if (error instanceof PolicyError) return new NextResponse(error.message, { status: 409 });
    throw error;
  }
}

export async function GET(_: Request, ctx: RouteContext<'/tentativas/[id]/defesa/transcricao'>) {
  const session = await getSession();
  if (!session) return new NextResponse('Não autenticado', { status: 401 });
  const { id } = await ctx.params;
  try {
    return NextResponse.json(await defenseProgress(session, id), { headers: { 'cache-control': 'private, no-store' } });
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof PolicyError) return new NextResponse('Não encontrado', { status: 404 });
    throw error;
  }
}
