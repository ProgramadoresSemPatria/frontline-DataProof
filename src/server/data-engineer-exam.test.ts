import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import type { AttemptDoc } from './db';

const mocked = vi.hoisted(() => ({
  data: vi.fn(),
  profile: vi.fn(),
  db: vi.fn(),
  findOneAndUpdate: vi.fn(),
  findOne: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('./data-engineer-question-bank', () => ({ loadDataEngineerQuestionBank: mocked.data }));
vi.mock('./profile-question-bank', () => ({ loadProfileQuestionBank: mocked.profile }));
vi.mock('./env', () => ({ env: () => ({ VARIANT_SECRET: 's'.repeat(32) }) }));
vi.mock('./db', () => ({
  db: mocked.db,
  col: {
    attempts: () => ({ findOneAndUpdate: mocked.findOneAndUpdate, findOne: mocked.findOne }),
  },
}));

import {
  ensureAttemptExam,
  ensureDataEngineerExam,
  generatePrivateDataEngineerExam,
  generatePrivateExam,
  isQuestionBankReady,
  QuestionBankUnavailableError,
} from './data-engineer-exam';

const rubric = { version: 'r1', criteria: [{ id: 'c1', description: 'C1', maxPoints: 10 }] };
const makeTemplates = (profile: 'data-engineer' | 'full-stack' | 'ai-engineer') => [
  ...Array.from({ length: 8 }, (_, i) => ({
    id: `a-${i + 1}`, profile, kind: 'analysis' as const, points: 2, parameters: [],
    promptTemplate: 'Pergunta?', options: [{ id: 'a', textTemplate: 'A' }, { id: 'b', textTemplate: 'B' }],
    correctOptionIdTemplate: 'a', wrongAnswerPenalty: 1 / 3, rubric,
  })),
  ...Array.from({ length: 3 }, (_, i) => ({
    id: `p-${i + 1}`, profile, kind: 'practice' as const, points: 10, parameters: [],
    language: profile === 'full-stack' ? ('typescript' as const) : ('python' as const),
    promptTemplate: 'Implemente.', visibleExamples: [
      { id: 'e1', description: 'E1', inputTemplate: '1', expectedOutputTemplate: '1' },
      { id: 'e2', description: 'E2', inputTemplate: '2', expectedOutputTemplate: '2' },
    ], rubric,
  })),
];

describe('disponibilidade dos bancos e persistência da prova', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.db.mockResolvedValue({});
    mocked.data.mockResolvedValue({ version: 'de-v1', qualityRubric: rubric, templates: makeTemplates('data-engineer') });
    mocked.profile.mockImplementation(async (p: 'full-stack' | 'ai-engineer') => ({
      version: `${p}-v1`, qualityRubric: rubric, templates: makeTemplates(p),
    }));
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

  it('gera prova privada, garante persistência única e valida trilha', async () => {
    const generated = await generatePrivateDataEngineerExam('attempt-1');
    expect(generated.profile).toBe('data-engineer');
    expect(generated.qualityRubric).toEqual(rubric);

    const baseAttempt = { _id: new ObjectId(), trackId: 'data-engineer' } as AttemptDoc;

    // Sem privateExam -> gera e persiste via findOneAndUpdate
    mocked.findOneAndUpdate.mockResolvedValueOnce({ ...baseAttempt, privateExam: generated });
    const pub1 = await ensureDataEngineerExam(baseAttempt);
    expect(pub1.profile).toBe('data-engineer');

    // Corrida: findOneAndUpdate retorna null, mas findOne encontra prova persistida
    mocked.findOneAndUpdate.mockResolvedValueOnce(null);
    mocked.findOne.mockResolvedValueOnce({ ...baseAttempt, privateExam: generated });
    const pub2 = await ensureAttemptExam(baseAttempt);
    expect(pub2.profile).toBe('data-engineer');

    // Falha ao persistir
    mocked.findOneAndUpdate.mockResolvedValueOnce(null);
    mocked.findOne.mockResolvedValueOnce(null);
    await expect(ensureAttemptExam(baseAttempt)).rejects.toThrow(/Não foi possível persistir/);

    // Perfil incompatível
    await expect(ensureAttemptExam({
      ...baseAttempt,
      privateExam: { ...generated, profile: 'full-stack' },
    })).rejects.toThrow(/não corresponde à trilha/);

    // ensureDataEngineerExam recusa outra trilha
    await expect(ensureDataEngineerExam({ ...baseAttempt, trackId: 'full-stack' } as AttemptDoc))
      .rejects.toThrow(/não pertence à trilha Data Engineer/);
  });
});
