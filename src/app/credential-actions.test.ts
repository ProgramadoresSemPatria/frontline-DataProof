import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import { issueCredentialAction, revokeCredentialAction } from './credential-actions';
import { CredentialConfigurationError } from '@/server/credential';
import { NotFoundError, PolicyError } from '@/server/learning';

const mocked = vi.hoisted(() => ({ requireAdmin: vi.fn(), requireUser: vi.fn(), revokeCredential: vi.fn(),
  issueApprovedCredential: vi.fn(), revalidatePath: vi.fn(), redirect: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: mocked.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocked.redirect }));
vi.mock('@/server/session', () => ({ requireAdmin: mocked.requireAdmin, requireUser: mocked.requireUser }));
vi.mock('@/server/credential', () => ({ issueApprovedCredential: mocked.issueApprovedCredential,
  CredentialConfigurationError: class CredentialConfigurationError extends Error {} }));
vi.mock('@/server/credential-revocation', () => ({ revokeCredential: mocked.revokeCredential }));

const admin = { userId: new ObjectId(), role: 'admin', name: 'Admin' };
const student = { userId: new ObjectId(), role: 'student', name: 'Estudante' };
const credentialId = String(new ObjectId());
function form(reason = 'Fraude comprovada na revisão.') {
  const data = new FormData();
  data.set('credentialId', credentialId);
  data.set('reason', reason);
  return data;
}

describe('ação administrativa de revogação', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.requireAdmin.mockResolvedValue(admin);
    mocked.revokeCredential.mockResolvedValue({ status: 'revoked' });
  });

  it('não altera credencial quando a autenticação nega acesso', async () => {
    mocked.requireAdmin.mockRejectedValue(new Error('Acesso negado'));
    await expect(revokeCredentialAction({}, form())).rejects.toThrow('Acesso negado');
    expect(mocked.revokeCredential).not.toHaveBeenCalled();
  });

  it('chama serviço com admin e devolve sucesso', async () => {
    await expect(revokeCredentialAction({}, form())).resolves.toEqual({ ok: 'Credencial revogada.' });
    expect(mocked.revokeCredential).toHaveBeenCalledWith(admin, credentialId, 'Fraude comprovada na revisão.');
    expect(mocked.revalidatePath).toHaveBeenCalledWith('/admin/credenciais');
  });

  it('mostra motivo inválido e credencial ausente sem declarar sucesso', async () => {
    mocked.revokeCredential.mockRejectedValueOnce(new PolicyError('Informe um motivo de 20 a 1000 caracteres.'));
    await expect(revokeCredentialAction({}, form('curto'))).resolves.toEqual({ error: 'Informe um motivo de 20 a 1000 caracteres.' });
    mocked.revokeCredential.mockRejectedValueOnce(new NotFoundError());
    await expect(revokeCredentialAction({}, form())).resolves.toEqual({ error: 'Credencial não encontrada.' });
    expect(mocked.revalidatePath).not.toHaveBeenCalled();
  });
});

describe('ação de emissão pelo titular', () => {
  const attemptId = new ObjectId().toHexString();
  const request = () => {
    const formData = new FormData();
    formData.set('attemptId', attemptId);
    return formData;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocked.requireUser.mockResolvedValue(student);
    mocked.issueApprovedCredential.mockResolvedValue({ _id: new ObjectId(credentialId) });
    mocked.redirect.mockImplementation(() => { throw new Error('Redirecionamento de teste'); });
  });

  it('consulta a emissão com a sessão e abre a verificação do certificado', async () => {
    await expect(issueCredentialAction({}, request())).rejects.toThrow('Redirecionamento de teste');
    expect(mocked.issueApprovedCredential).toHaveBeenCalledWith(student, attemptId);
    expect(mocked.revalidatePath).toHaveBeenCalledWith(`/tentativas/${attemptId}/resultado`);
    expect(mocked.redirect).toHaveBeenCalledWith(`/verify/${credentialId}`);
  });

  it('exibe emissor indisponível sem repassar informação de configuração', async () => {
    mocked.issueApprovedCredential.mockRejectedValueOnce(new CredentialConfigurationError('Chave de credencial inválida.'));
    await expect(issueCredentialAction({}, request())).resolves.toEqual({ error: 'A emissão de certificados está indisponível no momento.' });
    expect(mocked.redirect).not.toHaveBeenCalled();
  });

  it('mostra tentativa ausente ou não elegível sem abrir um certificado', async () => {
    mocked.issueApprovedCredential.mockRejectedValueOnce(new NotFoundError());
    await expect(issueCredentialAction({}, request())).resolves.toEqual({ error: 'Tentativa não encontrada.' });
    mocked.issueApprovedCredential.mockRejectedValueOnce(new PolicyError('A tentativa ainda não foi aprovada.'));
    await expect(issueCredentialAction({}, request())).resolves.toEqual({ error: 'A tentativa ainda não foi aprovada.' });
    expect(mocked.redirect).not.toHaveBeenCalled();
  });
});
