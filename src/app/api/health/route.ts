import { NextResponse } from 'next/server';
import { pingDb } from '@/server/db';

export const dynamic = 'force-dynamic';

/** Verificação de saúde da aplicação e conectividade com o MongoDB (sem expor segredos). */
export async function GET() {
  const startedAt = Date.now();
  try {
    await pingDb();
    return NextResponse.json(
      {
        status: 'ok',
        db: 'connected',
        latencyMs: Date.now() - startedAt,
        timestamp: new Date().toISOString(),
      },
      {
        status: 200,
        headers: { 'cache-control': 'no-store' },
      },
    );
  } catch (error) {
    console.error('[health] Falha na verificação do banco de dados:', error instanceof Error ? error.message : error);
    return NextResponse.json(
      {
        status: 'error',
        db: 'unavailable',
        timestamp: new Date().toISOString(),
      },
      {
        status: 503,
        headers: { 'cache-control': 'no-store' },
      },
    );
  }
}
