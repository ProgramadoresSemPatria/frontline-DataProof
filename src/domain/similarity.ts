import type { CandidateAnswers } from './contracts';

/** Limiar padrão de similaridade de Jaccard sobre k-shingles para gerar o sinal `envio_similar`. */
export const SIMILARITY_THRESHOLD = 0.8;

/** Quantidade mínima de tokens normalizados para evitar falsos positivos em respostas curtas ou vazias. */
export const MIN_COMPARABLE_TOKENS = 20;

/** Tamanho da janela de tokens usada na comparação. */
export const SHINGLE_SIZE = 4;

export type ComparableSubmission = {
  attemptId: string;
  userId: string;
  answers?: CandidateAnswers;
};

export type SimilarityMatch = {
  peerAttemptId: string;
  similarity: number;
};

/**
 * Extrai o conteúdo autoral (justificativas das questões de análise) de um conjunto de respostas.
 * Itens antigos de código (`practice`) gravados no Mongo são ignorados.
 */
export function extractComparableText(answers: CandidateAnswers | undefined): string {
  if (!answers?.length) return '';
  return answers
    .flatMap((answer) => (answer.kind === 'analysis' && typeof answer.justification === 'string' ? [answer.justification] : []))
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .join('\n');
}

/** Normaliza o texto removendo marcadores de comentário, acentos e variações de espaçamento. */
export function tokenizeNormalized(text: string): string[] {
  const withoutComments = text
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|\s)(?:\/\/|#|--).*$/gm, ' ');
  const normalized = withoutComments
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return normalized.match(/[a-z0-9_]+/g) ?? [];
}

/** Gera o conjunto de k-shingles de tokens consecutivos. */
export function buildShingles(tokens: readonly string[], size = SHINGLE_SIZE): Set<string> {
  const shingles = new Set<string>();
  if (size <= 0 || tokens.length < size) return shingles;
  for (let i = 0; i <= tokens.length - size; i += 1) {
    shingles.add(tokens.slice(i, i + size).join(' '));
  }
  return shingles;
}

/** Calcula o índice de Jaccard entre dois conjuntos de shingles, no intervalo [0, 1]. */
export function jaccardSimilarity(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  const [smaller, larger] = a.size <= b.size ? [a, b] : [b, a];
  for (const item of smaller) {
    if (larger.has(item)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/** Compara um envio contra envios anteriores de outros usuários na mesma trilha. */
export function findSimilarSubmissions(
  current: ComparableSubmission,
  peers: readonly ComparableSubmission[],
  options?: { threshold?: number; minTokens?: number; shingleSize?: number },
): SimilarityMatch[] {
  const threshold = options?.threshold ?? SIMILARITY_THRESHOLD;
  const minTokens = options?.minTokens ?? MIN_COMPARABLE_TOKENS;
  const shingleSize = options?.shingleSize ?? SHINGLE_SIZE;

  const currentTokens = tokenizeNormalized(extractComparableText(current.answers));
  if (currentTokens.length < minTokens) return [];
  const currentShingles = buildShingles(currentTokens, shingleSize);
  if (currentShingles.size === 0) return [];

  const matches: SimilarityMatch[] = [];
  for (const peer of peers) {
    if (peer.attemptId === current.attemptId || peer.userId === current.userId) continue;
    const peerTokens = tokenizeNormalized(extractComparableText(peer.answers));
    if (peerTokens.length < minTokens) continue;
    const similarity = jaccardSimilarity(currentShingles, buildShingles(peerTokens, shingleSize));
    if (similarity >= threshold) {
      matches.push({ peerAttemptId: peer.attemptId, similarity: Math.round(similarity * 1000) / 1000 });
    }
  }
  return matches.sort((left, right) => right.similarity - left.similarity);
}

/** Formata evidência curta sem PII para registro no evento `envio_similar`. */
export function formatSimilarityEvidence(match: SimilarityMatch): string {
  const percent = Math.round(match.similarity * 100);
  return `Similaridade de ${percent}% com a tentativa ${match.peerAttemptId}.`;
}
