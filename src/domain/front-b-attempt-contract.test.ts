import { describe, expect, it } from 'vitest';
import {
  FRONT_B_ATTEMPT_CONTRACT_VERSION,
  FrontBAttemptContextSchema,
} from './front-b-attempt-contract';

describe('contrato da tentativa para a Frente B', () => {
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
      correction: { status: 'not_requested' },
      interviewSource: { excerpts: [], criteria: [] },
    });
    expect(parsed).not.toHaveProperty('executions');
    expect(parsed.contractVersion).toBe('front-b-attempt-v2');
  });
});
