import { z } from 'zod';

export const DEFENSE_CRITERIA = ['entendimento', 'decisoes', 'coerencia'] as const;

const criterionSchema = z.object({
  id: z.enum(DEFENSE_CRITERIA),
  justification: z.string().trim().min(20).max(1000),
  quote: z.string().trim().min(1).max(500),
  score: z.number().int().min(0).max(5),
}).strict();

export const defenseEvaluationSchema = z.object({
  criteria: z.array(criterionSchema).length(3),
}).strict().refine(result => new Set(result.criteria.map(item => item.id)).size === 3,
  'Rubrica precisa conter três critérios distintos');

export type DefenseEvaluation = z.infer<typeof defenseEvaluationSchema> & {
  points: number;
  model: string;
  promptVersion: string;
  evaluatedAt: Date;
};

export function hasRecognizableSpeech(text: string): boolean {
  return /[\p{L}\p{N}]/u.test(text);
}

/** Trechos literais curtos que o modelo pode citar; preservam o texto transcrito. */
export function defenseQuoteOptions(transcripts: readonly string[]): string[] {
  const options = transcripts.flatMap(text => text.split(/[.!?\n]+/).flatMap(sentence => {
    const parts: string[] = [];
    for (let start = 0; start < sentence.length; start += 150) {
      const part = sentence.slice(start, start + 150).trim();
      if (part) parts.push(part);
    }
    return parts;
  }).slice(0, 15));
  return [...new Set(options)];
}

/** A IA justifica cada critério com fala realmente transcrita; a soma é calculada pelo servidor. */
export function parseDefenseEvaluation(raw: unknown, transcripts: readonly string[]) {
  if (transcripts.length !== 2 || transcripts.some(text => !text.trim())) throw new Error('Defesa incompleta');
  const result = defenseEvaluationSchema.parse(raw);
  for (const item of result.criteria) {
    if (!transcripts.some(text => text.includes(item.quote))) throw new Error(`Evidência não consta da transcrição: ${item.id}`);
  }
  return { ...result, points: result.criteria.reduce((sum, item) => sum + item.score, 0) };
}
