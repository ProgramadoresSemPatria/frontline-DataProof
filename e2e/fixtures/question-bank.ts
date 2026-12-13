/** Banco sintético sem conteúdo reservado real, usado somente quando o CI não tem a fonte privada. */
export function createSyntheticDataEngineerQuestionBank() {
  const rubric = {
    version: 'e2e-test-only',
    criteria: [{ id: 'resposta', description: 'Resposta sintética coerente.', maxPoints: 1 }],
  };
  const analysis = Array.from({ length: 8 }, (_, index) => ({
    id: `e2e-analysis-${index + 1}`,
    profile: 'data-engineer' as const,
    kind: 'analysis' as const,
    points: 1,
    parameters: [],
    promptTemplate: `Questão sintética ${index + 1}: qual alternativa de teste escolher?`,
    options: [{ id: 'a', textTemplate: 'Alternativa sintética A' }, { id: 'b', textTemplate: 'Alternativa sintética B' }],
    correctOptionIdTemplate: 'a',
    wrongAnswerPenalty: 1 / 3,
    rubric,
  }));
  return { version: 'data-engineer-v1', templates: analysis };
}

/** Test-only profile fixtures; never used by the public application or deployment. */
export function createSyntheticProfileQuestionBank(profile: 'full-stack' | 'ai-engineer') {
  const rubric = { version: 'e2e-profile-test-only', criteria: [{ id: 'criterion', description: 'Critério sintético de teste.', maxPoints: 1 }] };
  const analysis = Array.from({ length: 8 }, (_, index) => ({
    id: `e2e-${profile}-analysis-${index + 1}`,
    profile,
    kind: 'analysis' as const,
    points: 1,
    parameters: [],
    promptTemplate: `Questão sintética ${index + 1} do perfil ${profile}.`,
    options: [{ id: 'a', textTemplate: 'Opção de teste A' }, { id: 'b', textTemplate: 'Opção de teste B' }],
    correctOptionIdTemplate: 'a',
    rubric,
  }));
  return {
    profile,
    version: `e2e-${profile}-test-only`,
    templates: analysis,
  };
}
