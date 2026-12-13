import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocked = vi.hoisted(() => ({ db: vi.fn(), findOne: vi.fn() }));
vi.mock('./db', () => ({
  db: mocked.db,
  col: { questionBanks: () => ({ findOne: mocked.findOne }) },
}));

import { loadDataEngineerQuestionBank } from './data-engineer-question-bank';

const rubric = { version: 'v1', criteria: [{ id: 'c1', description: 'Critério.', maxPoints: 1 }] };
const validDoc = {
  _id: 'data-engineer',
  version: 'de-v1',
  qualityRubric: rubric,
  templates: [
    ...Array.from({ length: 8 }, (_, i) => ({
      id: `a-${i + 1}`, profile: 'data-engineer', kind: 'analysis', points: 2, parameters: [],
      promptTemplate: 'Pergunta?', options: [{ id: 'a', textTemplate: 'A' }, { id: 'b', textTemplate: 'B' }],
      correctOptionIdTemplate: 'a', rubric,
    })),
    ...Array.from({ length: 3 }, (_, i) => ({
      id: `p-${i + 1}`, profile: 'data-engineer', kind: 'practice', points: 10, parameters: [],
      language: 'python', promptTemplate: 'Implemente.', visibleExamples: [
        { id: 'e1', description: 'Ex 1', inputTemplate: '1', expectedOutputTemplate: '1' },
        { id: 'e2', description: 'Ex 2', inputTemplate: '2', expectedOutputTemplate: '2' },
      ], rubric,
    })),
  ],
};

describe('carregamento do banco privado Data Engineer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.db.mockResolvedValue({});
  });

  it('carrega banco antigo descartando questões práticas e rubrica de qualidade', async () => {
    mocked.findOne.mockResolvedValueOnce(validDoc);
    const bank = await loadDataEngineerQuestionBank();
    expect(bank.version).toBe('de-v1');
    expect(bank.templates).toHaveLength(8);
    expect(bank.templates.every((template) => template.kind === 'analysis')).toBe(true);
    expect(bank).not.toHaveProperty('qualityRubric');
  });

  it('lança erro claro quando ausente ou fora do contrato', async () => {
    mocked.findOne.mockResolvedValueOnce(null);
    await expect(loadDataEngineerQuestionBank()).rejects.toThrow(/ausente no MongoDB/);

    mocked.findOne.mockResolvedValueOnce({ version: 'de-v1', templates: [] });
    await expect(loadDataEngineerQuestionBank()).rejects.toThrow(/contrato esperado/);
  });
});
