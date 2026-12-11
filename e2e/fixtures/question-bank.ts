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
  const practice = Array.from({ length: 3 }, (_, index) => ({
    id: `e2e-practice-${index + 1}`,
    profile: 'data-engineer' as const,
    kind: 'practice' as const,
    points: 1,
    parameters: [],
    promptTemplate: `Exercício sintético ${index + 1}.`,
    language: 'python' as const,
    visibleExamples: [
      { id: 'entrada-1', description: 'Exemplo sintético 1.', inputTemplate: '1', expectedOutputTemplate: '1' },
      { id: 'entrada-2', description: 'Exemplo sintético 2.', inputTemplate: '2', expectedOutputTemplate: '2' },
    ],
    rubric,
  }));

  return { version: 'data-engineer-v1', qualityRubric: rubric, templates: [...analysis, ...practice] };
}

/** Test-only profile fixtures; never used by the public application or deployment. */
export function createSyntheticProfileQuestionBank(profile: 'full-stack' | 'ai-engineer') {
  const rubric = { version: 'e2e-profile-test-only', criteria: [{ id: 'criterion', description: 'Critério sintético de teste.', maxPoints: 1 }] };
  const practiceRubric = { ...rubric, criteria: [{ ...rubric.criteria[0], maxPoints: 10 }] };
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
  const practice = Array.from({ length: 3 }, (_, index) => ({
    id: `e2e-${profile}-practice-${index + 1}`,
    profile,
    kind: 'practice' as const,
    points: 10,
    parameters: [],
    language: (profile === 'full-stack' ? 'typescript' : 'python') as 'typescript' | 'python',
    promptTemplate: `Prática sintética ${index + 1} do perfil ${profile}.`,
    visibleExamples: [
      { id: 'input-1', description: 'Entrada sintética.', inputTemplate: '1', expectedOutputTemplate: '1' },
      { id: 'input-2', description: 'Outra entrada sintética.', inputTemplate: '2', expectedOutputTemplate: '2' },
    ],
    rubric: practiceRubric,
  }));
  return {
    profile,
    version: `e2e-${profile}-test-only`,
    qualityRubric: rubric,
    templates: [...analysis, ...practice],
  };
}
