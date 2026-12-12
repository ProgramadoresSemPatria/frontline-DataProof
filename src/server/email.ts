import 'server-only';
import { z } from 'zod';

const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const credentialIdSchema = z.string().regex(/^[a-f0-9]{24}$/i, 'Credencial inválida.');
const emailSchema = z.string().trim().email('E-mail de destino inválido.');

export type EmailConfig = { apiKey: string; from: string; baseUrl: string };

/** Lê a configuração sob demanda para o build não exigir segredo. */
export function emailConfig(): EmailConfig | null {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  const configured = process.env.CREDENTIAL_BASE_URL?.trim();
  if (!apiKey || !from || !configured) return null;
  const base = new URL(configured);
  if (base.protocol !== 'https:' || base.pathname !== '/' || base.search || base.hash) {
    throw new Error('CREDENTIAL_BASE_URL precisa ser uma origem HTTPS.');
  }
  return { apiKey, from, baseUrl: base.origin };
}

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export type CertificateEmailInput = { credentialId: string; name?: string; achievementName?: string };

export type CertificateEmail = { subject: string; text: string; html: string; verifyUrl: string };

/** Monta a mensagem sem tocar em rede nem no banco. */
export function certificateEmail(input: CertificateEmailInput, baseUrl: string): CertificateEmail {
  const verifyUrl = `${baseUrl}/verify/${input.credentialId}`;
  const subject = 'Seu certificado DataProof está pronto';
  const name = input.name?.trim();
  const achievement = input.achievementName?.trim() || 'sua certificação DataProof';
  const greeting = name ? `Olá, ${name}!` : 'Olá!';
  const text = [
    greeting,
    '',
    `Seu certificado de ${achievement} foi emitido e já pode ser verificado publicamente.`,
    '',
    `Verifique em: ${verifyUrl}`,
    '',
    'O QR code do certificado aponta para essa página, que mostra o estado atualizado da credencial.',
  ].join('\n');
  const html = `<!doctype html>
<html lang="pt-BR">
  <body style="margin:0;padding:24px;background:#0b1210;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#e8f2ee">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#111c18;border-radius:16px;overflow:hidden">
      <tr><td style="padding:28px 28px 8px">
        <p style="margin:0 0 4px;font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#7fe0c0">DataProof</p>
        <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3">${escapeHtml(greeting)}</h1>
        <p style="margin:0 0 8px;font-size:15px;line-height:1.6;color:#c9d8d2">Seu certificado de <strong>${escapeHtml(achievement)}</strong> foi emitido e já pode ser verificado publicamente.</p>
        <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#c9d8d2">O QR code do certificado aponta para a página abaixo, que mostra o estado atualizado da credencial.</p>
        <p style="margin:0 0 24px"><a href="${verifyUrl}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:#7fe0c0;color:#062018;font-weight:600;text-decoration:none">Verificar certificado</a></p>
        <p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:#8fa79f">Se o botão não abrir, copie o endereço:</p>
        <p style="margin:0 0 24px;font-size:13px;word-break:break-all;color:#7fe0c0">${verifyUrl}</p>
      </td></tr>
      <tr><td style="padding:16px 28px 28px;border-top:1px solid #1f2f29">
        <p style="margin:0;font-size:12px;line-height:1.6;color:#6f857d">Esta mensagem foi enviada porque uma credencial DataProof foi emitida para este endereço. Não responda a este e-mail.</p>
      </td></tr>
    </table>
  </body>
</html>`;
  return { subject, text, html, verifyUrl };
}

export type SendCertificateEmailInput = CertificateEmailInput & { to: string };

/** Envia um único e-mail de certificado pelo Resend. A chave de idempotência evita duplicatas em reenvios. */
export async function sendCertificateEmail(input: SendCertificateEmailInput): Promise<{ id: string }> {
  const to = emailSchema.parse(input.to);
  const credentialId = credentialIdSchema.parse(input.credentialId);
  const config = emailConfig();
  if (!config) throw new Error('Envio de e-mail não configurado.');
  const message = certificateEmail({ ...input, credentialId }, config.baseUrl);
  const response = await fetch(RESEND_ENDPOINT, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${config.apiKey}`,
      'content-type': 'application/json',
      'Idempotency-Key': `dataproof-certificate-${credentialId}-${to}`,
    },
    body: JSON.stringify({ from: config.from, to, subject: message.subject, text: message.text, html: message.html }),
  });
  if (!response.ok) throw new Error(`Falha no provedor de e-mail (${response.status}).`);
  const data = (await response.json()) as { id?: unknown };
  if (typeof data.id !== 'string' || !data.id) throw new Error('Resposta inválida do provedor de e-mail.');
  return { id: data.id };
}
