import { NextResponse } from 'next/server';
import { publicIssuerId, publicIssuerKeys } from '@/server/credential-verification';

export const dynamic = 'force-dynamic';

/** Documento público do emissor; não contém segredo de assinatura. */
export async function GET() {
  return NextResponse.json({
    '@context': ['https://www.w3.org/ns/did/v1', 'https://w3id.org/security/multikey/v1'],
    id: publicIssuerId(),
    assertionMethod: await publicIssuerKeys(),
  }, { headers: { 'cache-control': 'public, max-age=300' } });
}
