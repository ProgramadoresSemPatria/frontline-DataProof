import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocked = vi.hoisted(() => ({ db: vi.fn(), findOne: vi.fn() }));
vi.mock('./db', () => ({
  db: mocked.db,
  col: { questionBanks: () => ({ findOne: mocked.findOne }) },
}));

import { loadProfileQuestionBank } from './profile-question-bank';

const rubric = { version: 'v1', criteria: [{ id: 'c1', description: 'Critério.', maxPoints: 15 }] };
const makeBankDoc = (profile: 'full-stack' | 'ai-engineer', version = `${profile}-v1`) => ({
  _id: profile,
  version,
  qualityRubric: rubric,
  templates: [
    ...Array.from({ length: 8 }, (_, i) => ({
      id: `a-${i + 1}`, profile, kind: 'analysis', points: 2, parameters: [],
      promptTemplate: 'Pergunta?', options: [{ id: 'a', textTemplate: 'A' }, { id: 'b', textTemplate: 'B' }],
      correctOptionIdTemplate: 'a', rubric,
    })),
    ...Array.from({ length: 3 }, (_, i) => ({
      id: `p-${i + 1}`, profile, kind: 'practice', points: 10, parameters: [],
      language: profile === 'full-stack' ? 'typescript' : 'python', promptTemplate: 'Implemente.',
      visibleExamples: [
        { id: 'e1', description: 'Ex 1', inputTemplate: '1', expectedOutputTemplate: '1' },
        { id: 'e2', description: 'Ex 2', inputTemplate: '2', expectedOutputTemplate: '2' },
      ], rubric,
    })),
  ],
});

describe('carregamento dos bancos privados de perfil', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.db.mockResolvedValue({});
  });

  it('carrega bancos válidos de full-stack e ai-engineer', async () => {
    mocked.findOne.mockResolvedValueOnce(makeBankDoc('full-stack'));
    const fs = await loadProfileQuestionBank('full-stack');
    expect(fs.profile).toBe('full-stack');

    mocked.findOne.mockResolvedValueOnce(makeBankDoc('ai-engineer'));
    const ai = await loadProfileQuestionBank('ai-engineer');
    expect(ai.profile).toBe('ai-engineer');
  });

  it('falha quando banco está ausente, inválido ou é rascunho de demonstração', async () => {
    mocked.findOne.mockResolvedValueOnce(null);
    await expect(loadProfileQuestionBank('full-stack')).rejects.toThrow(/ausente no MongoDB/);

    mocked.findOne.mockResolvedValueOnce({ version: 'full-stack-v1', templates: [] });
    await expect(loadProfileQuestionBank('full-stack')).rejects.toThrow(/contrato esperado/);

    mocked.findOne.mockResolvedValueOnce(makeBankDoc('ai-engineer', 'ai-engineer-demo-draft-v1'));
    await expect(loadProfileQuestionBank('ai-engineer')).rejects.toThrow(/contrato esperado/);
  });
});
