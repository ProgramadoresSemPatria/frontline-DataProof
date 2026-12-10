import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import { revokeCredentialAction } from './credential-actions';
import { NotFoundError, PolicyError } from '@/server/learning';

const mocked = vi.hoisted(() => ({ requireAdmin: vi.fn(), revokeCredential: vi.fn(), revalidatePath: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: mocked.revalidatePath }));
vi.mock('@/server/session', () => ({ requireAdmin: mocked.requireAdmin }));
vi.mock('@/server/credential-revocation', () => ({ revokeCredential: mocked.revokeCredential }));

const admin = { userId: new ObjectId(), role: 'admin', name: 'Admin' };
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
