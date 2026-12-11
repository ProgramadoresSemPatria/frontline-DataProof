import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({
  data: vi.fn(),
  profile: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('./data-engineer-question-bank', () => ({ loadDataEngineerQuestionBank: mocked.data }));
vi.mock('./profile-question-bank', () => ({ loadProfileQuestionBank: mocked.profile }));

import { generatePrivateExam, isQuestionBankReady, QuestionBankUnavailableError } from './data-engineer-exam';

describe('disponibilidade dos bancos por Path', () => {
  beforeEach(() => {
    mocked.data.mockReset().mockResolvedValue({ version: 'de-v1', templates: [] });
    mocked.profile.mockReset().mockResolvedValue({ version: 'profile-v1', templates: [] });
  });

  it('consulta o banco privado do Path escolhido', async () => {
    expect(await isQuestionBankReady('data-engineer')).toBe(true);
    expect(await isQuestionBankReady('full-stack')).toBe(true);
    expect(await isQuestionBankReady('ai-engineer')).toBe(true);
    expect(mocked.data).toHaveBeenCalledTimes(1);
    expect(mocked.profile).toHaveBeenNthCalledWith(1, 'full-stack');
    expect(mocked.profile).toHaveBeenNthCalledWith(2, 'ai-engineer');
  });

  it('bloqueia a escolha antes de criar prova quando banco está ausente ou inválido', async () => {
    mocked.profile.mockRejectedValue(new Error('Banco ausente ou inválido'));
    expect(await isQuestionBankReady('full-stack')).toBe(false);
    await expect(generatePrivateExam('attempt-id', 'full-stack')).rejects.toBeInstanceOf(QuestionBankUnavailableError);
  });
});
