import Image from 'next/image';
import Link from 'next/link';
import QRCode from 'qrcode';
import { CredentialPrintButton } from '@/components/CredentialPrintButton';
import { verifyStoredCredential } from '@/server/credential-verification';

export const dynamic = 'force-dynamic';

const labels = {
  valid: { title: 'Credencial válida', detail: 'A assinatura foi conferida e a credencial está ativa.', tone: 'ok' },
  revoked: { title: 'Credencial revogada', detail: 'Esta credencial foi revogada e não deve ser aceita.', tone: 'bad' },
  invalid: { title: 'Credencial inválida', detail: 'A assinatura ou os dados da credencial não passaram na verificação.', tone: 'bad' },
  not_yet_valid: { title: 'Credencial ainda não válida', detail: 'O período de validade desta credencial ainda não começou.', tone: 'warn' },
  expired: { title: 'Credencial expirada', detail: 'O período de validade desta credencial terminou.', tone: 'warn' },
  not_found: { title: 'Credencial não encontrada', detail: 'Confira o endereço informado. Não encontramos esta credencial.', tone: 'warn' },
} as const;

export default async function VerifyPage({ params }: PageProps<'/verify/[id]'>) {
  const { id } = await params;
  const result = await verifyStoredCredential(id);
  const view = labels[result.status];
  const credential = result.status === 'valid' || result.status === 'revoked' ? result.credential : undefined;
  const url = credential?.id.replace('/credentials/', '/verify/');
  const qr = url ? await QRCode.toDataURL(url, { errorCorrectionLevel: 'M', margin: 2, width: 240 }) : null;
  const linkedin = credential && url && result.status === 'valid' ? new URL('https://www.linkedin.com/profile/add') : null;
  if (linkedin && credential && url) {
    linkedin.searchParams.set('startTask', 'CERTIFICATION_NAME');
    linkedin.searchParams.set('name', credential.credentialSubject.achievement.name);
    linkedin.searchParams.set('organizationName', credential.issuer.name);
    linkedin.searchParams.set('issueYear', credential.validFrom.slice(0, 4));
    linkedin.searchParams.set('issueMonth', String(Number(credential.validFrom.slice(5, 7))));
    linkedin.searchParams.set('certId', id);
    linkedin.searchParams.set('certUrl', url);
  }

  return <main>
    <p className="small muted"><Link href="/">DataProof</Link> / Verificar credencial</p>
    <h1>Verificação de certificado</h1>
    <section className={credential ? `certificate certificate-${result.status}` : 'card'} aria-live="polite">
      {credential && <div className="certificate-top"><strong className="certificate-brand">DataProof<span>.</span></strong><span className="certificate-kicker">Certificação prática verificável</span></div>}
      {credential && <div className="certificate-seal" aria-hidden="true">DP<span>✓</span></div>}
      <p className={`tag ${view.tone}`} data-testid="credential-status">{view.title}</p>
      {!credential && <p>{view.detail}</p>}
      {credential && <>
        <p className="certificate-eyebrow">Certificado de conclusão</p>
        <h2>{credential.credentialSubject.achievement.name}</h2>
        <p className="certificate-description">{credential.credentialSubject.achievement.description}</p>
        <p className="certificate-issuer">Emitido por <strong>{credential.issuer.name}</strong> em {new Date(credential.validFrom).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}</p>
        <p className="certificate-id">Código de verificação <code>{id}</code></p>
        {result.status === 'revoked' && <p className="certificate-warning">{view.detail}</p>}
        {url && qr && <div className="credential-share">
          <Image src={qr} width={136} height={136} alt="QR code para esta página de verificação" unoptimized />
          <div><p>Compartilhe este endereço para consultar o estado atualizado da credencial.</p>
            <a href={url}>{url}</a>
            <p className="credential-no-print"><a href={`/credentials/${id}`} download>Baixar credencial em JSON</a></p>
            <p className="credential-no-print"><a href={qr} download={`dataproof-qr-${id}.png`}>Baixar QR em PNG</a></p>
            <CredentialPrintButton />
            {linkedin && <p className="credential-no-print"><a href={linkedin.toString()} target="_blank" rel="noreferrer">Adicionar ao LinkedIn</a></p>}
          </div>
        </div>}
      </>}
    </section>
    <p className="small muted">O estado mostrado aqui é consultado no momento da visita. O QR leva apenas a esta página.</p>
  </main>;
}
