/**
 * Nota final (P16). Três componentes com pesos 50 / 15 / 15 definidos pelo produto (sem testes por bloco).
 * A nota é normalizada para 0–100: total = pontos obtidos ÷ soma dos pesos × 100.
 * Corte 75 e mínimo de 50% por componente aprovados em 2026-12-08; resultados registram versão e estado da política.
 * Marcar vídeo assistido e a entrevista simulada nunca entram aqui.
 */
export type Component = 'functionality' | 'quality' | 'defense';

export type ScoringPolicy = {
  version: string;
  /** `proposal` para configurações ainda não aprovadas; resultados assim não habilitam certificado. */
  status: 'proposal' | 'approved';
  weights: Record<Component, number>;
  passScore: number;
  /** Fração mínima (0–1) de cada componente. */
  minimumPerComponent: Partial<Record<Component, number>>;
};

export const DEFAULT_POLICY: ScoringPolicy = {
  version: '2026-12-politica-aprovada-v1',
  status: 'approved',
  weights: { functionality: 50, quality: 15, defense: 15 },
  passScore: 75,
  minimumPerComponent: { functionality: 0.5, quality: 0.5, defense: 0.5 },
};

export type ComponentScores = Record<Component, number>; // cada um em 0–1
export type CriticalCheck = { id: string; label: string; passed: boolean };

export type ScoreResult = {
  policyVersion: string;
  policyStatus: ScoringPolicy['status'];
  total: number; // 0–100, duas casas
  points: Record<Component, number>;
  maxPoints: number;
  passed: boolean;
  reasons: string[];
};

export const COMPONENT_LABEL: Record<Component, string> = {
  functionality: 'funcionamento do desafio prático', quality: 'qualidade técnica da entrega', defense: 'defesa com IA',
};

export function validatePolicy(p: ScoringPolicy) {
  const weights = Object.values(p.weights);
  if (weights.some(w => !(w > 0))) throw new Error('Todo peso precisa ser positivo');
  if (p.passScore < 0 || p.passScore > 100) throw new Error('Nota de corte fora de 0–100');
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Cálculo determinístico: mesma entrada → mesmo resultado. Critérios críticos prevalecem sobre a soma. */
export function computeScore(scores: ComponentScores, critical: CriticalCheck[], policy: ScoringPolicy = DEFAULT_POLICY): ScoreResult {
  validatePolicy(policy);
  const points = {} as Record<Component, number>;
  for (const c of Object.keys(policy.weights) as Component[]) points[c] = round2(clamp01(scores[c]) * policy.weights[c]);
  const maxPoints = Object.values(policy.weights).reduce((a, b) => a + b, 0);
  const total = round2((Object.values(points).reduce((a, b) => a + b, 0) / maxPoints) * 100);
  const reasons: string[] = [];
  for (const check of critical) if (!check.passed) reasons.push(`Requisito crítico não atendido: ${check.label}`);
  for (const [c, min] of Object.entries(policy.minimumPerComponent) as [Component, number][]) {
    if (clamp01(scores[c]) < min) reasons.push(`Mínimo de ${Math.round(min * 100)}% em ${COMPONENT_LABEL[c]} não atingido`);
  }
  if (total < policy.passScore) reasons.push(`Nota ${total} abaixo do corte ${policy.passScore}`);
  return { policyVersion: policy.version, policyStatus: policy.status, total, points, maxPoints, passed: reasons.length === 0, reasons };
}
