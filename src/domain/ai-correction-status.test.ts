import { describe, expect, it } from 'vitest';
import {
  AI_CORRECTION_STATUSES, InvalidAiCorrectionTransitionError, canTransitionAiCorrection,
  normalizeAiCorrectionStatus, storedStatusesOf, transitionAiCorrection,
} from './ai-correction-status';

describe('estados da correção por IA', () => {
  it('falha de infraestrutura volta para a fila e pode concluir com nota', () => {
    let status = transitionAiCorrection('queued', 'infra_failure');
    status = transitionAiCorrection(status, 'queued');
    expect(transitionAiCorrection(status, 'completed')).toBe('completed');
  });
  it('correção concluída não volta para a fila nem é refeita', () => {
    for (const to of AI_CORRECTION_STATUSES) expect(canTransitionAiCorrection('completed', to)).toBe(false);
    expect(() => transitionAiCorrection('completed', 'queued')).toThrow(InvalidAiCorrectionTransitionError);
  });
  it('recusa saltos não previstos', () => {
    expect(canTransitionAiCorrection('infra_failure', 'completed')).toBe(false);
    expect(() => transitionAiCorrection('queued', 'queued')).toThrow(/queued → queued/);
  });
  it('lê os nomes antigos gravados no banco', () => {
    expect(normalizeAiCorrectionStatus('pending')).toBe('queued');
    expect(normalizeAiCorrectionStatus('error')).toBe('infra_failure');
    expect(transitionAiCorrection('error', 'queued')).toBe('queued');
    expect(storedStatusesOf('infra_failure')).toEqual(['infra_failure', 'error']);
    expect(storedStatusesOf('queued')).toEqual(['queued', 'pending']);
  });
});
