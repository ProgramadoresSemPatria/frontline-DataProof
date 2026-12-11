import Image from 'next/image';
import Link from 'next/link';
import { BrandMark, Icon } from '@/components/landing/Icons';
import './certificate.css';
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
  const qr = url ? await QRCode.toDataURL(url, { errorCorrectionLevel: 'M', margin: 4, width: 240 }) : null;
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

  return <main className="challenge-page certificate-page">
    <header className="certificate-header">
      <Link href="/" className="certificate-brand"><BrandMark width={30} height={30} />DataProof</Link>
      <h1>Verificação de certificado</h1>
    </header>
    <section className="certificate-sheet" aria-labelledby="certificate-title">
      {result.status === 'valid' && <div className="certificate-seal" role="img" aria-label="Selo DataProof de certificado verificado">
        <BrandMark width={28} height={28} />
        <span>DataProof</span>
        <small>Verificado</small>
      </div>}
      <div className={`certificate-status ${view.tone}`} data-testid="credential-status">
        <Icon name={view.tone === 'ok' ? 'shield-check' : view.tone === 'bad' ? 'x' : 'clock'} width={18} height={18} />
        {view.title}
      </div>
      {credential ? <>
        <h2 id="certificate-title">{credential.credentialSubject.achievement.name}</h2>
        <p className="certificate-detail">{view.detail}</p>
        <dl className="certificate-facts">
          <div><dt>Emitida por</dt><dd>{credential.issuer.name}</dd></div>
          <div><dt>Data de emissão</dt><dd><time dateTime={credential.validFrom}>{new Date(credential.validFrom).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}</time></dd></div>
          <div><dt>Identificador</dt><dd><code>{id}</code></dd></div>
        </dl>
        {url && qr && <div className="certificate-verification">
          <Image src={qr} width={240} height={240} alt="QR code para esta página de verificação" unoptimized />
          <div><h3>Verificação pública</h3>
            <p>Escaneie o QR ou acesse o endereço para consultar o estado atual desta credencial.</p>
            <a href={url}>{url}</a>
          </div>
        </div>}
      </> : <h2 id="certificate-title" className="certificate-message">{view.detail}</h2>}
    </section>
    {credential && url && qr && <div className="certificate-tools credential-no-print">
      <CredentialPrintButton />
      {linkedin && <a href={linkedin.toString()} target="_blank" rel="noreferrer">Adicionar ao LinkedIn</a>}
      <a href={`/credentials/${id}`} download>Baixar credencial em JSON</a>
      <a href={qr} download={`dataproof-qr-${id}.png`}>Baixar QR em PNG</a>
    </div>}
  </main>;
}
