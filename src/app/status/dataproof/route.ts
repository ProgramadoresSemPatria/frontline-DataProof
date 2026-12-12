import { NextResponse } from 'next/server';
import { CredentialConfigurationError, credentialIssueConfig } from '@/server/credential';
import { db } from '@/server/db';
import { buildStatusList } from '@/server/status-list';

export const dynamic = 'force-dynamic';

/** Lista de status portátil (Bitstring Status List v1.0) assinada pelo emissor. */
export async function GET() {
  try {
    const config = credentialIssueConfig();
    const list = await buildStatusList(await db(), config);
    return new NextResponse(JSON.stringify(list), {
      headers: { 'content-type': 'application/vc+ld+json; charset=utf-8', 'cache-control': 'no-store' },
    });
  } catch (error) {
    if (error instanceof CredentialConfigurationError) {
      return new NextResponse('Lista de status indisponível', { status: 503, headers: { 'cache-control': 'no-store' } });
    }
    throw error;
  }
}
