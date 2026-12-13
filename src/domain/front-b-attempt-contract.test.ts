import { describe, expect, it } from 'vitest';
import {
  FRONT_B_ATTEMPT_CONTRACT_VERSION,
  FrontBAttemptContextSchema,
  FrontBExecutionSchema,
} from './front-b-attempt-contract';

describe('contrato da tentativa para a Frente B', () => {
  it('valida execução do cliente e rejeita aprovados acima do total', () => {
    expect(FrontBExecutionSchema.safeParse({
      at: '2026-12-10T10:00:00.000Z',
      language: 'python',
      status: 'concluida',
      passed: 2,
      total: 2,
      trust: 'client_reported',
    }).success).toBe(true);

    expect(FrontBExecutionSchema.safeParse({
      at: '2026-12-10T10:00:00.000Z',
      language: 'python',
      status: 'concluida',
      passed: 3,
      total: 2,
      trust: 'client_reported',
    }).success).toBe(false);
  });

  it('valida o envelope completo da tentativa', () => {
    const parsed = FrontBAttemptContextSchema.parse({
      contractVersion: FRONT_B_ATTEMPT_CONTRACT_VERSION,
      attempt: {
        id: '6759a0f12b3c4d5e6f708192',
        trackId: 'data-engineer',
        trackVersion: 1,
        submittedAt: '2026-12-10T10:00:00.000Z',
      },
      exam: {
        schemaVersion: 1,
        profile: 'data-engineer',
        questionBankVersion: 'v1',
        questions: [
          {
            id: 'q1',
            kind: 'analysis',
            prompt: 'Pergunta?',
            points: 2,
            options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }],
          },
        ],
      },
      answers: [{ kind: 'analysis', questionId: 'q1', selectedOptionId: 'a', justification: '' }],
      executions: [],
      correction: { status: 'not_requested' },
      interviewSource: { excerpts: [], criteria: [] },
    });
    expect(parsed.contractVersion).toBe('front-b-attempt-v1');
  });
});
