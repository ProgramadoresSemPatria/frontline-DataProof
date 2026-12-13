import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { certificateEmail, emailConfig, sendCertificateEmail } from './email';

vi.mock('server-only', () => ({}));

const credentialId = '507f1f77bcf86cd799439011';

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv('RESEND_API_KEY', 're_test');
  vi.stubEnv('EMAIL_FROM', 'DataProof <certificados@example.test>');
  vi.stubEnv('CREDENTIAL_BASE_URL', 'https://example.test');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('envio do certificado por e-mail', () => {
  it('monta o link de verificação e escapa dados do candidato', () => {
    const message = certificateEmail({ credentialId, name: '<b>Ana</b>', achievementName: 'Data Engineer' }, 'https://example.test');
    expect(message.verifyUrl).toBe(`https://example.test/verify/${credentialId}`);
    expect(message.html).toContain('&lt;b&gt;Ana&lt;/b&gt;');
    expect(message.html).not.toContain('<b>Ana</b>');
    expect(message.text).toContain(`https://example.test/verify/${credentialId}`);
    expect(message.subject).toContain('certificado');
  });

  it('exige chave, remetente e origem HTTPS na configuração', () => {
    vi.stubEnv('RESEND_API_KEY', '');
    expect(emailConfig()).toBeNull();
    vi.stubEnv('RESEND_API_KEY', 're_test');
    vi.stubEnv('CREDENTIAL_BASE_URL', 'http://example.test');
    expect(() => emailConfig()).toThrow('HTTPS');
  });

  it('envia pelo Resend com chave de idempotência', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'email-1' }), {
      status: 200, headers: { 'content-type': 'application/json' },
    }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await sendCertificateEmail({ to: 'aluno@example.test', credentialId, name: 'Ana', achievementName: 'Data Engineer' });

    expect(result.id).toBe('email-1');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.headers).toMatchObject({
      authorization: 'Bearer re_test',
      'Idempotency-Key': `dataproof-certificate-${credentialId}-aluno@example.test`,
    });
    const body = JSON.parse(String(init.body)) as Record<string, string>;
    expect(body.to).toBe('aluno@example.test');
    expect(body.from).toBe('DataProof <certificados@example.test>');
    expect(body.html).toContain(`/verify/${credentialId}`);
  });

  it('falha fechado sem configuração e com destinatário inválido', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    await expect(sendCertificateEmail({ to: 'aluno@example.test', credentialId })).rejects.toThrow('não configurado');
    vi.stubEnv('RESEND_API_KEY', 're_test');
    await expect(sendCertificateEmail({ to: 'invalido', credentialId })).rejects.toThrow();
    await expect(sendCertificateEmail({ to: 'aluno@example.test', credentialId: 'invalido' })).rejects.toThrow('Credencial');
  });

  it('não inventa sucesso quando o provedor falha ou retorna id inválido', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('erro', { status: 500 })));
    await expect(sendCertificateEmail({ to: 'aluno@example.test', credentialId })).rejects.toThrow('500');

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: '' }), { status: 200 })));
    await expect(sendCertificateEmail({ to: 'aluno@example.test', credentialId })).rejects.toThrow('Resposta inválida');

    const minimal = certificateEmail({ credentialId }, 'https://example.test');
    expect(minimal.text).toContain('Olá!');
    expect(minimal.text).toContain('sua certificação DataProof');
  });
});
